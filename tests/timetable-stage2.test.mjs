import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {migrate} from '../database/migrate.mjs';
import {requireMatchingTarget} from '../database/connection-target.mjs';
import {postgresConnectionOptions} from '../backend/config.mjs';
import {previewTimetableSlot} from '../backend/academics/timetable-rules.mjs';

/**
 * Seeds one tenant with one or two schools, two teachers and three sections
 * per school. Parent rows are inserted with FK triggers disabled to keep the
 * fixture small; slot rows are inserted with triggers on so the real conflict
 * guard is exercised.
 * @param {(sql:string,params?:unknown[])=>Promise<{rows:any[]}>} q
 * @param {{schools?:number}} [options]
 * @returns {Promise<object>} ids and helpers used by the tests
 */
async function seedTenant(q, {schools = 1} = {}) {
  const tenant = randomUUID();
  await q('SET session_replication_role = replica');
  await q("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,'Fixture','US','UTC','onboarding','US','USD')", [tenant]);
  const memberships = [];
  const teachers = [];
  for (let i = 0; i < 2; i++) {
    const membership = (await q("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now(),1) RETURNING id", [tenant, randomUUID()])).rows[0].id;
    memberships.push(membership);
    teachers.push((await q("INSERT INTO app.staff_user_bindings(tenant_id,staff_id,membership_id,verified_at,status) VALUES ($1,$2,$3,now(),'active') RETURNING id", [tenant, randomUUID(), membership])).rows[0].id);
  }
  const membership = memberships[0];
  const out = {tenant, membership, teachers, schools: [], assignments: {}};
  for (let s = 0; s < schools; s++) {
    const school = (await q("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$3,'draft','en','UTC') RETURNING id", [tenant, `Fixture school ${s}`, `S${s}`])).rows[0].id;
    const year = (await q("INSERT INTO app.academic_years(tenant_id,school_id,label,starts_on,ends_on,status) VALUES ($1,$2,'2026/27','2026-09-01','2027-06-30','draft') RETURNING id", [tenant, school])).rows[0].id;
    const subject = (await q("INSERT INTO app.subjects(tenant_id,school_id,code,name,status) VALUES ($1,$2,'MAT','Mathematics','active') RETURNING id", [tenant, school])).rows[0].id;
    const sections = {};
    for (const name of ['6A', '6B', '8B']) {
      sections[name] = (await q("INSERT INTO app.sections(tenant_id,academic_year_id,grade_id,programme_id,campus_id,name,capacity) VALUES ($1,$2,$3,$4,$5,$6,30) RETURNING id", [tenant, year, randomUUID(), randomUUID(), randomUUID(), `${school}-${name}`])).rows[0].id;
    }
    const assign = async (teacher, section) => (await q("INSERT INTO app.teacher_assignments(tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id) VALUES ($1,$2,$3,$4,$5,$6,'2026-09-01',$7) RETURNING id", [tenant, school, teacher, year, section, subject, membership])).rows[0].id;
    out.schools.push(school);
    out.assignments[school] = {
      t1_6A: await assign(teachers[0], sections['6A']),
      t2_6A: await assign(teachers[1], sections['6A']),
      t1_6B: await assign(teachers[0], sections['6B']),
      t2_8B: await assign(teachers[1], sections['8B']),
    };
  }
  await q('SET session_replication_role = origin');
  return out;
}

/**
 * Inserts an active teaching slot under the guarded trigger.
 * @param {(sql:string,params?:unknown[])=>Promise<{rows:any[]}>} q
 * @param {{tenant:string,membership:string}} w
 * @returns {(assignmentId:string,weekday:number,start:number,end:number)=>Promise<{rows:any[]}>}
 */
const insertSlotWith = (q, w) => (assignmentId, weekday, start, end) => q(
  'INSERT INTO app.teacher_timetable_slots(tenant_id,assignment_id,weekday,start_minute,end_minute,created_by_membership_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
  [w.tenant, assignmentId, weekday, start, end, w.membership],
);

/** @param {unknown} err @returns {string} SQLSTATE or empty string */
const codeOf = (err) => (err && typeof err === 'object' && 'code' in err ? String(err.code) : '');

/** @returns {Promise<PGlite>} a fresh migrated embedded database */
async function freshDb() {
  const db = new PGlite();
  await migrate(db);
  return db;
}

/**
 * Creates a PGlite-backed tenant fixture and helpers.
 * @returns {Promise<{db:PGlite,w:object,insert:Function,count:()=>Promise<number>}>}
 */
async function pgliteWorld() {
  const raw = await freshDb();
  const db = {query: (o, p) => (typeof o === 'string' ? raw.query(o, p) : raw.query(o.text, o.values))};
  const q = (s, p) => db.query(s, p);
  const w = await seedTenant(q);
  const insert = insertSlotWith(q, w);
  const count = async () => Number((await q("SELECT count(*)::int AS n FROM app.teacher_timetable_slots WHERE status='active'")).rows[0].n);
  return {db, w, insert, count};
}

test('Same section with two teachers at overlapping times is rejected by preview and by the database guard', async () => {
  const {db, w, insert, count} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  await insert(a.t1_6A, 1, 540, 600);

  const preview = await previewTimetableSlot(db, w.tenant, {assignment_id: a.t2_6A, weekday: 1, start_minute: 570, end_minute: 630});
  assert.equal(preview.valid, false);
  assert.deepEqual(preview.conflicts.map((c) => c.code), ['SECTION_CONFLICT']);

  await assert.rejects(insert(a.t2_6A, 1, 570, 630), (err) => codeOf(err) === '23505');
  assert.equal(await count(), 1);
});

test('One teacher teaching two sections at overlapping times is rejected by preview and by the database guard', async () => {
  const {db, w, insert, count} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  await insert(a.t1_6A, 2, 540, 600);

  const preview = await previewTimetableSlot(db, w.tenant, {assignment_id: a.t1_6B, weekday: 2, start_minute: 570, end_minute: 630});
  assert.equal(preview.valid, false);
  assert.deepEqual(preview.conflicts.map((c) => c.code), ['TEACHER_CONFLICT']);

  await assert.rejects(insert(a.t1_6B, 2, 570, 630), (err) => codeOf(err) === '23505');
  assert.equal(await count(), 1);
});

test('Class 6A with four periods and Class 8B with nine periods are both allowed', async () => {
  const {w, insert, count} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  for (let i = 0; i < 4; i++) await insert(a.t1_6A, 1, 540 + i * 60, 600 + i * 60);
  for (let i = 0; i < 9; i++) await insert(a.t2_8B, 1, 540 + i * 60, 600 + i * 60);
  assert.equal(await count(), 13);
});

test('Back-to-back double period is allowed, and an overlapping extension is rejected', async () => {
  const {db, w, insert} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  await insert(a.t1_6A, 3, 540, 600);

  const adjacent = await previewTimetableSlot(db, w.tenant, {assignment_id: a.t1_6A, weekday: 3, start_minute: 600, end_minute: 660});
  assert.equal(adjacent.valid, true);
  await insert(a.t1_6A, 3, 600, 660);

  const overlapping = await previewTimetableSlot(db, w.tenant, {assignment_id: a.t1_6A, weekday: 3, start_minute: 630, end_minute: 690});
  assert.equal(overlapping.valid, false);
  assert.deepEqual(overlapping.conflicts.map((c) => c.code).sort(), ['SECTION_CONFLICT', 'TEACHER_CONFLICT']);
});

test('Preview never writes: row count is unchanged after conflicting, valid and malformed previews', async () => {
  const {db, w, insert, count} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  const existing = (await insert(a.t1_6A, 4, 540, 600)).rows[0].id;
  const before = await count();

  await previewTimetableSlot(db, w.tenant, {assignment_id: a.t2_6A, weekday: 4, start_minute: 570, end_minute: 630});
  await previewTimetableSlot(db, w.tenant, {assignment_id: a.t2_8B, weekday: 5, start_minute: 540, end_minute: 600});
  const malformed = await previewTimetableSlot(db, w.tenant, {assignment_id: a.t2_8B, weekday: 5, start_minute: 600, end_minute: 600});

  assert.equal(malformed.valid, false);
  assert.equal(await count(), before);
  const row = (await db.query('SELECT status FROM app.teacher_timetable_slots WHERE id=$1', [existing])).rows[0];
  assert.equal(row.status, 'active');
});

test('Rejected writes leave the existing approved slot untouched', async () => {
  const {db, w, insert} = await pgliteWorld();
  const a = w.assignments[w.schools[0]];
  const approved = (await insert(a.t1_6A, 5, 540, 600)).rows[0].id;
  await assert.rejects(insert(a.t2_6A, 5, 540, 600), (err) => codeOf(err) === '23505');
  const row = (await db.query('SELECT start_minute,end_minute,status FROM app.teacher_timetable_slots WHERE id=$1', [approved])).rows[0];
  assert.deepEqual({...row}, {start_minute: 540, end_minute: 600, status: 'active'});
});

const runPostgresRace = process.env.MYSCHOOL_TEST_TIMETABLE_POSTGRES === '1';

/** Compare the configured owner and runtime targets before creating a disposable schema. */
async function verifyRaceDatabase(owner) {
  const runtime = new pg.Client({...postgresConnectionOptions(process.env.DATABASE_URL), connectionTimeoutMillis: 10000});
  const identity = 'SELECT current_database() AS database,inet_server_addr()::text AS address,inet_server_port() AS port';
  try {
    await runtime.connect();
    const [expected, actual] = await Promise.all([runtime.query(identity), owner.query(identity)]);
    requireMatchingTarget(expected.rows[0], actual.rows[0]);
  } finally {
    await runtime.end();
  }
}

/** Test the deployed guard with real transactions while leaving application tables out of the fixture. */
test('Same teacher in two schools: overlapping concurrent writes allow only one to succeed', {
  skip: !runPostgresRace && 'opt in with MYSCHOOL_TEST_TIMETABLE_POSTGRES=1 against the configured test database',
  timeout: 90000
}, async () => {
  assert.ok(process.env.DATABASE_URL, 'Load .env.runtime before running the PostgreSQL timetable test');
  const connection = {
    ...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL),
    connectionTimeoutMillis: 10000,
    statement_timeout: 12000
  };
  const schema = 'myschool_timetable_test_' + randomUUID().replaceAll('-', '');
  const setup = new pg.Client(connection);
  let created = false;
  try {
    await setup.connect();
    await verifyRaceDatabase(setup);
    await setup.query('BEGIN');
    await setup.query('SET LOCAL search_path = pg_catalog');
    const guard = (await setup.query(`SELECT pg_get_functiondef(t.tgfoid) AS body,pg_get_triggerdef(t.oid) AS trigger
      FROM pg_trigger t WHERE t.tgrelid='app.teacher_timetable_slots'::regclass
      AND t.tgname='teacher_timetable_slot_guard' AND t.tgenabled IN ('O','A')`)).rows[0];
    assert.ok(guard, 'The installed timetable slot guard must be enabled');
    await setup.query('CREATE SCHEMA ' + schema);
    for (const table of ['schools', 'teacher_assignments', 'teacher_timetable_slots']) {
      await setup.query(`CREATE TABLE ${schema}.${table} (LIKE app.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    await setup.query(guard.body.replaceAll('app.', schema + '.'));
    await setup.query(`ALTER FUNCTION ${schema}.guard_teacher_timetable_slot() SET search_path TO pg_catalog, ${schema}`);
    await setup.query(guard.trigger.replaceAll('app.', schema + '.'));

    const tenant = randomUUID(), teacher = randomUUID(), member = randomUUID();
    const assignments = [];
    for (const code of ['RACE-A', 'RACE-B']) {
      const school = (await setup.query(`INSERT INTO ${schema}.schools
        (tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$2,'draft','en','UTC') RETURNING id`, [tenant, code])).rows[0].id;
      const assignment = (await setup.query(`INSERT INTO ${schema}.teacher_assignments
        (tenant_id,school_id,staff_binding_id,academic_year_id,section_id,subject_id,starts_on,assigned_by_membership_id)
        VALUES ($1,$2,$3,$4,$5,$6,current_date,$7) RETURNING id`,
      [tenant, school, teacher, randomUUID(), randomUUID(), randomUUID(), member])).rows[0].id;
      assignments.push(assignment);
    }
    await setup.query('COMMIT');
    created = true;

    /** Observe a real PostgreSQL lock wait before committing or rolling back the first writer. */
    async function scenario(commitFirst, weekday, isolation) {
      const first = new pg.Client(connection), second = new pg.Client(connection);
      const insert = `INSERT INTO ${schema}.teacher_timetable_slots
        (tenant_id,assignment_id,weekday,start_minute,end_minute,created_by_membership_id) VALUES ($1,$2,$3,$4,$5,$6)`;
      try {
        await Promise.all([first.connect(), second.connect()]);
        await first.query('BEGIN ISOLATION LEVEL ' + isolation);
        await first.query(insert, [tenant, assignments[0], weekday, 540, 600, member]);
        await second.query('BEGIN ISOLATION LEVEL ' + isolation);
        let outcome;
        const pending = second.query(insert, [tenant, assignments[1], weekday, 570, 630, member])
          .then(() => ({ok: true}), error => ({ok: false, code: codeOf(error)}))
          .then(result => {outcome = result; return result;});
        const deadline = Date.now() + 7000;
        let waiting = false;
        while (!outcome && Date.now() < deadline) {
          waiting = (await setup.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS waiting', [first.processID, second.processID])).rows[0].waiting;
          if (waiting) break;
          await pause(50);
        }
        assert.equal(waiting, true, 'The second writer must wait for the first writer’s database lock');
        await first.query(commitFirst ? 'COMMIT' : 'ROLLBACK');
        let result = await pending;
        if (result.ok) {
          try {await second.query('COMMIT');}
          catch (error) {result = {ok: false, code: codeOf(error)};}
        } else await second.query('ROLLBACK');
        if (commitFirst) {
          // A serializable writer can see a retryable snapshot conflict first. A fresh attempt must see the saved slot.
          await assert.rejects(second.query(insert, [tenant, assignments[1], weekday, 570, 630, member]), error => codeOf(error) === '23505');
        }
        const rows = (await setup.query(`SELECT assignment_id FROM ${schema}.teacher_timetable_slots WHERE tenant_id=$1 AND weekday=$2`, [tenant, weekday])).rows;
        assert.deepEqual(rows.map(row => row.assignment_id), [assignments[commitFirst ? 0 : 1]]);
        return result;
      } finally {
        await first.end();
        await second.end();
      }
    }

    assert.deepEqual(await scenario(true, 6, 'READ COMMITTED'), {ok: false, code: '23505'});
    assert.deepEqual(await scenario(false, 7, 'READ COMMITTED'), {ok: true});
    assert.deepEqual(await scenario(true, 1, 'SERIALIZABLE'), {ok: false, code: '40001'});
    assert.deepEqual(await scenario(false, 2, 'SERIALIZABLE'), {ok: true});
  } finally {
    try {
      if (created) {
        await setup.query('DROP SCHEMA ' + schema + ' CASCADE');
        assert.equal((await setup.query('SELECT to_regnamespace($1) IS NULL AS removed', [schema])).rows[0].removed, true);
      }
    } finally {
      await setup.end();
    }
  }
});
