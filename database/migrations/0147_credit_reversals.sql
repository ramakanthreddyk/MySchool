CREATE TABLE app.credit_reversals (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 transfer_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES app.users(id),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 1000),
 UNIQUE(tenant_id,transfer_id),
 FOREIGN KEY(tenant_id,transfer_id) REFERENCES app.fee_credits(tenant_id,id),
 request_key text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,actor_id,request_key)
);
ALTER TABLE app.credit_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.credit_reversals FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_boundary ON app.credit_reversals USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT ON app.credit_reversals TO myschool_runtime;


CREATE VIEW app.active_fee_credits WITH (security_invoker=true) AS
 SELECT t.* FROM app.fee_credits t WHERE NOT EXISTS
 (SELECT 1 FROM app.credit_reversals r WHERE r.tenant_id=t.tenant_id AND r.transfer_id=t.id);
GRANT SELECT ON app.active_fee_credits TO myschool_runtime;

CREATE OR REPLACE VIEW app.effective_student_charges WITH (security_invoker=true) AS
 SELECT c.id,c.tenant_id,c.created_at,c.updated_at,c.version,c.school_id,c.student_id,
 c.fee_item_id,c.assignment_id,c.enrolment_id,c.category,c.description,c.period_label,c.currency,
 coalesce((SELECT a.amount FROM app.opening_adjustments a WHERE a.tenant_id=c.tenant_id
  AND a.charge_id=c.id ORDER BY a.revision DESC LIMIT 1),c.amount) AS amount,
 c.due_on,c.status,c.cancelled_reason,c.cancelled_by_user_id,c.cancelled_at,
 coalesce((SELECT sum(r.amount) FROM app.opening_refunds r WHERE r.tenant_id=c.tenant_id AND r.charge_id=c.id),0) AS refunded,
 coalesce((SELECT sum(t.amount) FROM app.active_fee_credits t WHERE t.tenant_id=c.tenant_id AND t.target_id=c.id),0)
 - coalesce((SELECT sum(t.amount) FROM app.active_fee_credits t WHERE t.tenant_id=c.tenant_id AND t.charge_id=c.id),0) AS transferred
 FROM app.student_charges c;
GRANT SELECT ON app.effective_student_charges TO myschool_runtime;

CREATE OR REPLACE FUNCTION app.protect_applied_credit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
BEGIN
 IF NEW.status='cancelled' AND EXISTS(SELECT 1 FROM app.active_fee_credits WHERE tenant_id=NEW.tenant_id AND target_id=NEW.id)
 THEN RAISE EXCEPTION 'Charge has applied credit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;

-- A subsequent refund or onward transfer can leave insufficient funds at the destination.
CREATE FUNCTION app.guard_credit_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE t app.fee_credits%ROWTYPE;
BEGIN
 SELECT * INTO STRICT t FROM app.fee_credits WHERE tenant_id=NEW.tenant_id AND id=NEW.transfer_id;
 PERFORM 1 FROM app.student_charges WHERE tenant_id=t.tenant_id AND id IN (t.charge_id,t.target_id)
 AND status='open' ORDER BY id FOR UPDATE;
 IF t.actor_id=NEW.actor_id OR NOT EXISTS(
  SELECT 1 FROM app.effective_student_charges c JOIN app.student_charges s ON s.tenant_id=c.tenant_id AND s.id=t.charge_id
  WHERE c.tenant_id=t.tenant_id AND c.id=t.target_id AND c.status='open' AND s.status='open'
  AND c.transferred-c.refunded+coalesce((SELECT sum(a.amount) FROM app.fee_payment_allocations a
   JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
   WHERE a.tenant_id=c.tenant_id AND a.charge_id=c.id AND p.status='recorded'),0)>=t.amount
 ) THEN RAISE EXCEPTION 'Credit cannot be reversed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_credit_reversal BEFORE INSERT ON app.credit_reversals FOR EACH ROW EXECUTE FUNCTION app.guard_credit_reversal();
