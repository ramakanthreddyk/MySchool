-- Existing 0147 entries represent full reversals. Preserve them verbatim.
ALTER TABLE app.credit_reversals DROP CONSTRAINT credit_reversals_tenant_id_transfer_id_key,
 ADD COLUMN amount numeric(12,2) CHECK(amount>0),
 ADD COLUMN remaining_before numeric(12,2) CHECK(remaining_before>=amount);
CREATE INDEX credit_reversals_transfer ON app.credit_reversals(tenant_id,transfer_id,recorded_at);

CREATE OR REPLACE VIEW app.active_fee_credits WITH (security_invoker=true) AS
 SELECT t.tenant_id,t.id,t.charge_id,t.actor_id,(t.amount-x.used)::numeric(12,2) AS amount,
 t.credit_before,t.target_id,t.due_before,t.request_key,t.recorded_at
 FROM app.fee_credits t CROSS JOIN LATERAL (
  SELECT coalesce(sum(coalesce(r.amount,t.amount)),0) AS used FROM app.credit_reversals r
  WHERE r.tenant_id=t.tenant_id AND r.transfer_id=t.id
 ) x WHERE t.amount>x.used;

CREATE OR REPLACE FUNCTION app.guard_credit_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,app AS $$
DECLARE t app.fee_credits%ROWTYPE;
BEGIN
 SELECT * INTO STRICT t FROM app.fee_credits WHERE tenant_id=NEW.tenant_id AND id=NEW.transfer_id;
 PERFORM 1 FROM app.student_charges WHERE tenant_id=t.tenant_id AND id IN (t.charge_id,t.target_id)
 AND status='open' ORDER BY id FOR UPDATE;
 IF NEW.amount IS NULL OR NEW.remaining_before IS NULL OR NEW.remaining_before IS DISTINCT FROM
 (SELECT amount FROM app.active_fee_credits WHERE tenant_id=t.tenant_id AND id=t.id)
 OR t.actor_id=NEW.actor_id OR NOT EXISTS(
  SELECT 1 FROM app.effective_student_charges c JOIN app.student_charges s ON s.tenant_id=c.tenant_id AND s.id=t.charge_id
  WHERE c.tenant_id=t.tenant_id AND c.id=t.target_id AND c.status='open' AND s.status='open'
  AND c.transferred-c.refunded+coalesce((SELECT sum(a.amount) FROM app.fee_payment_allocations a
   JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
   WHERE a.tenant_id=c.tenant_id AND a.charge_id=c.id AND p.status='recorded'),0)>=NEW.amount
 ) THEN RAISE EXCEPTION 'Credit cannot be reversed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
