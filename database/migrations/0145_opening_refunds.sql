-- A manual refund is an independent cash movement. Original receipts remain intact.
ALTER TABLE app.opening_adjustments DROP CONSTRAINT opening_adjustments_check;
ALTER TABLE app.opening_adjustments ADD CONSTRAINT valid_adjustment
 CHECK(paid>0 AND previous_amount>=0 AND amount>=0 AND amount<=100000000 AND amount<>previous_amount);

CREATE TABLE app.opening_refunds (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 charge_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES app.users(id),
 amount numeric(12,2) NOT NULL CHECK(amount>0 AND amount<=100000000),
 credit_before numeric(12,2) NOT NULL CHECK(credit_before>=amount),
 reference text NOT NULL CHECK(length(btrim(reference)) BETWEEN 1 AND 100),
 request_key text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,actor_id,request_key),
 FOREIGN KEY(tenant_id,charge_id) REFERENCES app.student_charges(tenant_id,id)
);
CREATE UNIQUE INDEX opening_refunds_reference ON app.opening_refunds(tenant_id,lower(btrim(reference)));
CREATE INDEX opening_refunds_charge ON app.opening_refunds(tenant_id,charge_id);
ALTER TABLE app.opening_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.opening_refunds FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.opening_refunds USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.opening_refunds TO myschool_runtime;

CREATE FUNCTION app.check_opening_refund() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE available numeric;
BEGIN
 PERFORM 1 FROM app.student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id FOR UPDATE;
 SELECT coalesce((SELECT sum(a.amount) FROM app.fee_payment_allocations a
  JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
  WHERE a.tenant_id=c.tenant_id AND a.charge_id=c.id AND p.status='recorded'),0)
  - c.amount - coalesce((SELECT sum(r.amount) FROM app.opening_refunds r
    WHERE r.tenant_id=c.tenant_id AND r.charge_id=c.id),0) INTO available
 FROM app.effective_student_charges c WHERE c.tenant_id=NEW.tenant_id AND c.id=NEW.charge_id AND c.status='open'
 AND EXISTS(SELECT 1 FROM app.opening_adjustments h WHERE h.tenant_id=c.tenant_id AND h.charge_id=c.id);
 IF available IS DISTINCT FROM NEW.credit_before THEN RAISE EXCEPTION 'Credit changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER opening_refund_guard BEFORE INSERT ON app.opening_refunds FOR EACH ROW EXECUTE FUNCTION app.check_opening_refund();

CREATE OR REPLACE VIEW app.effective_student_charges WITH (security_invoker=true) AS
 SELECT c.id,c.tenant_id,c.created_at,c.updated_at,c.version,c.school_id,c.student_id,
 c.fee_item_id,c.assignment_id,c.enrolment_id,c.category,c.description,c.period_label,c.currency,
 coalesce((SELECT a.amount FROM app.opening_adjustments a WHERE a.tenant_id=c.tenant_id
  AND a.charge_id=c.id ORDER BY a.revision DESC LIMIT 1),c.amount) AS amount,
 c.due_on,c.status,c.cancelled_reason,c.cancelled_by_user_id,c.cancelled_at,
 coalesce((SELECT sum(r.amount) FROM app.opening_refunds r WHERE r.tenant_id=c.tenant_id AND r.charge_id=c.id),0) AS refunded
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
 SELECT paid_now-refunded INTO paid_now FROM app.effective_student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id;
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
 SELECT amount+refunded INTO charge.amount FROM app.effective_student_charges WHERE tenant_id=NEW.tenant_id AND id=NEW.charge_id;
 IF payment.status<>'recorded' OR charge.status<>'open' OR charge.student_id<>payment.student_id OR charge.school_id<>payment.school_id OR charge.currency<>payment.currency THEN
  RAISE EXCEPTION 'Allocation target mismatch' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(a.amount),0) INTO charge_paid FROM app.fee_payment_allocations a JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
  WHERE a.tenant_id=NEW.tenant_id AND a.charge_id=NEW.charge_id AND p.status='recorded';
 SELECT coalesce(sum(amount),0) INTO payment_used FROM app.fee_payment_allocations WHERE tenant_id=NEW.tenant_id AND payment_id=NEW.payment_id;
 IF charge_paid+NEW.amount>charge.amount OR payment_used+NEW.amount>payment.amount THEN RAISE EXCEPTION 'Allocation exceeds balance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
