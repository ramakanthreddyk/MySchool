CREATE TABLE app.fee_credits (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 charge_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES app.users(id),
 amount numeric(12,2) NOT NULL CHECK(amount>0 AND amount<=100000000),
 credit_before numeric(12,2) NOT NULL CHECK(credit_before>=amount),
 target_id uuid NOT NULL CHECK(target_id<>charge_id), due_before numeric(12,2) NOT NULL CHECK(due_before>=amount),
 FOREIGN KEY(tenant_id,target_id) REFERENCES app.student_charges(tenant_id,id),
 request_key text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,actor_id,request_key),
 FOREIGN KEY(tenant_id,charge_id) REFERENCES app.student_charges(tenant_id,id)
);
CREATE INDEX fee_credits_target ON app.fee_credits(tenant_id,target_id);
CREATE INDEX fee_credits_charge ON app.fee_credits(tenant_id,charge_id);
ALTER TABLE app.fee_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.fee_credits FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.fee_credits USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.fee_credits TO myschool_runtime;

CREATE OR REPLACE VIEW app.effective_student_charges WITH (security_invoker=true) AS
 SELECT c.id,c.tenant_id,c.created_at,c.updated_at,c.version,c.school_id,c.student_id,
 c.fee_item_id,c.assignment_id,c.enrolment_id,c.category,c.description,c.period_label,c.currency,
 coalesce((SELECT a.amount FROM app.opening_adjustments a WHERE a.tenant_id=c.tenant_id
  AND a.charge_id=c.id ORDER BY a.revision DESC LIMIT 1),c.amount) AS amount,
 c.due_on,c.status,c.cancelled_reason,c.cancelled_by_user_id,c.cancelled_at,
 coalesce((SELECT sum(r.amount) FROM app.opening_refunds r WHERE r.tenant_id=c.tenant_id AND r.charge_id=c.id),0) AS refunded,
 coalesce((SELECT sum(t.amount) FROM app.fee_credits t WHERE t.tenant_id=c.tenant_id AND t.target_id=c.id),0)
 - coalesce((SELECT sum(t.amount) FROM app.fee_credits t WHERE t.tenant_id=c.tenant_id AND t.charge_id=c.id),0) AS transferred
 FROM app.student_charges c;
GRANT SELECT ON app.effective_student_charges TO myschool_runtime;

CREATE OR REPLACE FUNCTION app.check_opening_adjustment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE paid_now numeric; current_amount numeric; target uuid;
BEGIN
 SELECT CASE WHEN r.revision IS NULL THEN o.charge_id ELSE r.replacement_charge END INTO target
 FROM app.opening_charges o LEFT JOIN app.opening_corrections r USING(tenant_id,source_id)
 WHERE o.tenant_id=NEW.tenant_id AND o.source_id=NEW.source_id ORDER BY r.revision DESC LIMIT 1;
 PERFORM 1 FROM app.student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id FOR UPDATE;
 SELECT amount INTO current_amount FROM app.effective_student_charges
 WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id AND status='open';
 SELECT coalesce(sum(a.amount),0) INTO paid_now FROM app.fee_payment_allocations a
 JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
 WHERE a.tenant_id=NEW.tenant_id AND a.charge_id=NEW.charge_id AND p.status='recorded';
 SELECT paid_now-refunded+transferred INTO paid_now FROM app.effective_student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id;
 IF target IS DISTINCT FROM NEW.charge_id OR current_amount IS DISTINCT FROM NEW.previous_amount
 OR paid_now<>NEW.paid OR NOT EXISTS (
   SELECT 1 FROM app.school_history h WHERE h.tenant_id=NEW.tenant_id AND h.enrolment_id=NEW.source_id
    AND h.revision=NEW.revision AND h.actor_id=NEW.actor_id AND (h.snapshot->'balance'->>'amount')::numeric=NEW.amount
 ) THEN RAISE EXCEPTION 'Opening adjustment changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION app.guard_fee_allocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE charge app.student_charges%ROWTYPE; payment app.fee_payments%ROWTYPE; charge_paid numeric; payment_used numeric;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Allocations are append-only' USING ERRCODE='23514'; END IF;
 SELECT * INTO payment FROM app.fee_payments WHERE tenant_id=NEW.tenant_id AND id=NEW.payment_id FOR UPDATE;
 SELECT * INTO charge FROM app.student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id FOR UPDATE;
 SELECT amount+refunded-transferred INTO charge.amount FROM app.effective_student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id;
 IF payment.status<>'recorded' OR charge.status<>'open' OR charge.student_id<>payment.student_id OR charge.school_id<>payment.school_id OR charge.currency<>payment.currency THEN
  RAISE EXCEPTION 'Allocation target mismatch' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(a.amount),0) INTO charge_paid FROM app.fee_payment_allocations a JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
  WHERE a.tenant_id=NEW.tenant_id AND a.charge_id=NEW.charge_id AND p.status='recorded';
 SELECT coalesce(sum(amount),0) INTO payment_used FROM app.fee_payment_allocations WHERE tenant_id=NEW.tenant_id AND payment_id=NEW.payment_id;
 IF charge_paid+NEW.amount>charge.amount OR payment_used+NEW.amount>payment.amount THEN RAISE EXCEPTION 'Allocation exceeds balance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION app.check_opening_refund() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE available numeric;
BEGIN
 PERFORM 1 FROM app.student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id FOR UPDATE;
 SELECT coalesce((SELECT sum(a.amount) FROM app.fee_payment_allocations a
  JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
  WHERE a.tenant_id=c.tenant_id AND a.charge_id=c.id AND p.status='recorded'),0)
  + c.transferred - c.amount - coalesce((SELECT sum(r.amount) FROM app.opening_refunds r
    WHERE r.tenant_id=c.tenant_id AND r.charge_id=c.id),0) INTO available
 FROM app.effective_student_charges c WHERE c.tenant_id=NEW.tenant_id AND c.id=NEW.charge_id AND c.status='open'
 AND EXISTS(SELECT 1 FROM app.opening_adjustments h WHERE h.tenant_id=c.tenant_id AND h.charge_id=c.id);
 IF available IS DISTINCT FROM NEW.credit_before THEN RAISE EXCEPTION 'Credit changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;

-- Lock both accounts in stable order and verify both snapshots on every insert.
CREATE FUNCTION app.check_fee_credit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 PERFORM 1 FROM app.student_charges WHERE tenant_id=NEW.tenant_id AND id IN (NEW.charge_id,NEW.target_id) ORDER BY id FOR UPDATE;
 IF NOT EXISTS (
  WITH balances AS (
   SELECT c.*,c.amount+c.refunded-c.transferred-coalesce((SELECT sum(a.amount)
    FROM app.fee_payment_allocations a JOIN app.fee_payments p USING(tenant_id)
    WHERE p.id=a.payment_id AND p.status='recorded' AND a.tenant_id=c.tenant_id AND a.charge_id=c.id),0) AS due
   FROM app.effective_student_charges c WHERE c.tenant_id=NEW.tenant_id AND c.status='open' AND c.id IN (NEW.charge_id,NEW.target_id)
  )
  SELECT 1 FROM balances s JOIN balances t USING(student_id,school_id,currency)
  WHERE s.id=NEW.charge_id AND t.id=NEW.target_id AND -s.due=NEW.credit_before AND t.due=NEW.due_before
 ) THEN RAISE EXCEPTION 'Credit or outstanding amount changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER fee_credit_guard BEFORE INSERT ON app.fee_credits FOR EACH ROW EXECUTE FUNCTION app.check_fee_credit();

CREATE FUNCTION app.protect_applied_credit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status='cancelled' AND EXISTS(SELECT 1 FROM app.fee_credits WHERE tenant_id=NEW.tenant_id AND target_id=NEW.id)
 THEN RAISE EXCEPTION 'Charge has applied credit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER protect_applied_credit BEFORE UPDATE OF status ON app.student_charges FOR EACH ROW EXECUTE FUNCTION app.protect_applied_credit();
