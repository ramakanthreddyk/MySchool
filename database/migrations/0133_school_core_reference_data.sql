-- Support default onboarding and plan assignment without a fixture seed.
-- Existing catalogue definitions, currency settings and access grants stay intact.
INSERT INTO app.currencies(code,name,minor_units,active)
VALUES ('INR','Indian rupee',2,true) ON CONFLICT (code) DO NOTHING;

INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest)
SELECT key,module,action,false,'{"schema_version":1,"kind":"manifest","entries":[]}'::jsonb
FROM (VALUES
 ('academic-structure.academic_years.list','F04','list'),
 ('academic-structure.academic_years.view','F04','view'),
 ('academic-structure.academic_years.create','F04','create'),
 ('academic-structure.academic_years.edit','F04','edit'),
 ('academic-structure.terms.list','F04','list'),
 ('academic-structure.terms.view','F04','view'),
 ('academic-structure.terms.create','F04','create'),
 ('academic-structure.terms.edit','F04','edit'),
 ('students.students.list','F03','list'),
 ('students.students.view','F03','view'),
 ('students.students.create','F03','create'),
 ('students.students.edit','F03','edit'),
 ('students.guardians.list','F03','list'),
 ('students.guardians.view','F03','view'),
 ('students.guardians.create','F03','create'),
 ('students.guardians.edit','F03','edit'),
 ('students.guardian_links.list','F03','list'),
 ('students.guardian_links.view','F03','view'),
 ('students.guardian_links.create','F03','create'),
 ('students.guardian_links.edit','F03','edit'),
 ('academic-structure.programmes.list','F04','list'),
 ('academic-structure.programmes.view','F04','view'),
 ('academic-structure.programmes.create','F04','create'),
 ('academic-structure.programmes.edit','F04','edit'),
 ('academic-structure.grades.list','F04','list'),
 ('academic-structure.grades.view','F04','view'),
 ('academic-structure.grades.create','F04','create'),
 ('academic-structure.grades.edit','F04','edit'),
 ('academic-structure.sections.list','F04','list'),
 ('academic-structure.sections.view','F04','view'),
 ('academic-structure.sections.create','F04','create'),
 ('academic-structure.sections.edit','F04','edit'),
 ('academic-structure.academic_years.activate','F04','activate')
) AS required(key,module,action)
ON CONFLICT (key) DO NOTHING;
