-- The doctor's medical council number, printed on prescriptions once their papers are checked.
ALTER TABLE __SCHEMA__.doctors ADD COLUMN IF NOT EXISTS council_number TEXT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS doctors_council_number_uidx ON __SCHEMA__.doctors (upper(council_number)) WHERE council_number IS NOT NULL;

-- Prices: a group for the till, and which fees every visit starts with.
ALTER TABLE __SCHEMA__.billing_services ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'OTHER';
ALTER TABLE __SCHEMA__.billing_services ADD COLUMN IF NOT EXISTS on_every_visit BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE __SCHEMA__.billing_services DROP CONSTRAINT IF EXISTS billing_services_category_chk;
ALTER TABLE __SCHEMA__.billing_services ADD CONSTRAINT billing_services_category_chk
  CHECK (category IN ('FEE', 'MEDICINE', 'PROCEDURE', 'LAB', 'OTHER'));
UPDATE __SCHEMA__.billing_services SET
  category = CASE code WHEN 'DOC_CONSULT' THEN 'FEE' WHEN 'CLINIC_FEE' THEN 'FEE' WHEN 'MEDICAL_CERTIFICATE' THEN 'FEE'
    WHEN 'MEDICINES' THEN 'MEDICINE' WHEN 'NURSING_PROCEDURE' THEN 'PROCEDURE' WHEN 'LAB_INVESTIGATION' THEN 'LAB' ELSE 'OTHER' END,
  on_every_visit = code IN ('DOC_CONSULT', 'CLINIC_FEE'),
  name = CASE code WHEN 'DOC_CONSULT' THEN 'Doctor’s fee' WHEN 'CLINIC_FEE' THEN 'Clinic fee' WHEN 'MEDICINES' THEN 'Medicines'
    WHEN 'NURSING_PROCEDURE' THEN 'Dressing or injection' WHEN 'LAB_INVESTIGATION' THEN 'Lab test'
    WHEN 'MEDICAL_CERTIFICATE' THEN 'Medical certificate' WHEN 'OTHER_SERVICES' THEN 'Other' ELSE name END
WHERE created_by = '00000000-0000-0000-0000-000000000001';

ALTER TABLE __SCHEMA__.billing_sequences ADD COLUMN IF NOT EXISTS refund_seq BIGINT NOT NULL DEFAULT 0;
ALTER TABLE __SCHEMA__.billing_settings ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

-- Pressing the button twice makes one bill.
ALTER TABLE __SCHEMA__.invoices ADD COLUMN IF NOT EXISTS request_key TEXT NULL;
ALTER TABLE __SCHEMA__.invoices ADD COLUMN IF NOT EXISTS request_hash TEXT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_request_key_uidx ON __SCHEMA__.invoices (request_key) WHERE request_key IS NOT NULL;

ALTER TABLE __SCHEMA__.invoices DROP CONSTRAINT IF EXISTS invoices_issued_chk;
ALTER TABLE __SCHEMA__.invoices ADD CONSTRAINT invoices_issued_chk
  CHECK (status = 'DRAFT' OR (invoice_number IS NOT NULL AND issued_at IS NOT NULL AND issued_by IS NOT NULL AND invoice_total > 0));
ALTER TABLE __SCHEMA__.invoices DROP CONSTRAINT IF EXISTS invoices_sum_chk;
ALTER TABLE __SCHEMA__.invoices ADD CONSTRAINT invoices_sum_chk
  CHECK (invoice_total = subtotal - discount_total + tax_total);

CREATE INDEX IF NOT EXISTS invoices_patient_idx ON __SCHEMA__.invoices (patient_id);
CREATE INDEX IF NOT EXISTS invoices_issued_idx ON __SCHEMA__.invoices (issued_at);
CREATE INDEX IF NOT EXISTS invoices_created_idx ON __SCHEMA__.invoices (created_at);
CREATE INDEX IF NOT EXISTS invoice_items_invoice_idx ON __SCHEMA__.invoice_items (invoice_id, position);
CREATE INDEX IF NOT EXISTS payments_invoice_idx ON __SCHEMA__.payments (invoice_id);
CREATE INDEX IF NOT EXISTS payments_recorded_idx ON __SCHEMA__.payments (recorded_at);
CREATE INDEX IF NOT EXISTS payment_refunds_payment_idx ON __SCHEMA__.payment_refunds (payment_id);
CREATE INDEX IF NOT EXISTS payment_refunds_recorded_idx ON __SCHEMA__.payment_refunds (recorded_at);
CREATE INDEX IF NOT EXISTS invoice_credit_notes_invoice_idx ON __SCHEMA__.invoice_credit_notes (invoice_id);
CREATE INDEX IF NOT EXISTS invoice_credit_notes_issued_idx ON __SCHEMA__.invoice_credit_notes (issued_at);

-- What each bill comes to, in one place, so every screen and report agrees.
CREATE OR REPLACE VIEW __SCHEMA__.bill_totals AS
SELECT t.*,
  CASE
    WHEN t.status <> 'ISSUED' THEN t.status
    WHEN t.balance < 0 THEN 'EXCESS'
    WHEN t.balance = 0 AND t.credited = t.total THEN 'CREDITED'
    WHEN t.balance = 0 THEN 'PAID'
    WHEN t.paid - t.refunded > 0 THEN 'PART'
    ELSE 'UNPAID'
  END AS settlement
FROM (
  SELECT i.id AS invoice_id, i.status, i.invoice_total AS total, p.paid, r.refunded, c.credited,
    i.invoice_total - c.credited - (p.paid - r.refunded) AS balance
  FROM __SCHEMA__.invoices i
  CROSS JOIN LATERAL (SELECT COALESCE(SUM(x.amount), 0) AS paid FROM __SCHEMA__.payments x WHERE x.invoice_id = i.id) p
  CROSS JOIN LATERAL (SELECT COALESCE(SUM(y.amount), 0) AS refunded FROM __SCHEMA__.payment_refunds y JOIN __SCHEMA__.payments x ON x.id = y.payment_id WHERE x.invoice_id = i.id) r
  CROSS JOIN LATERAL (SELECT COALESCE(SUM(z.amount), 0) AS credited FROM __SCHEMA__.invoice_credit_notes z WHERE z.invoice_id = i.id) c
) t;

-- An issued bill cannot be altered or removed, whatever the program does.
CREATE OR REPLACE FUNCTION __SCHEMA__.keep_issued_bill() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  may_change TEXT[] := ARRAY['status', 'voided_at', 'voided_by', 'void_reason', 'version', 'updated_at'];
BEGIN
  IF OLD.status = 'DRAFT' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF NEW.status = 'VOIDED' THEN RAISE EXCEPTION 'A draft is deleted, not cancelled' USING ERRCODE = 'P0001'; END IF;
    IF NEW.status = 'ISSUED' AND NEW.subtotal IS DISTINCT FROM (SELECT COALESCE(SUM(x.quantity * x.unit_price), 0) FROM __SCHEMA__.invoice_items x WHERE x.invoice_id = NEW.id) THEN
      RAISE EXCEPTION 'The bill does not match its items' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'ISSUED' AND NEW.status = 'VOIDED'
     AND to_jsonb(NEW) - may_change = to_jsonb(OLD) - may_change
     AND NOT EXISTS (SELECT 1 FROM __SCHEMA__.payments x WHERE x.invoice_id = OLD.id)
     AND NOT EXISTS (SELECT 1 FROM __SCHEMA__.invoice_credit_notes x WHERE x.invoice_id = OLD.id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Issued bills cannot be changed' USING ERRCODE = 'P0001';
END $$;
DROP TRIGGER IF EXISTS keep_issued ON __SCHEMA__.invoices;
CREATE TRIGGER keep_issued BEFORE UPDATE OR DELETE ON __SCHEMA__.invoices
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.keep_issued_bill();

CREATE OR REPLACE FUNCTION __SCHEMA__.keep_issued_items() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bill UUID := CASE WHEN TG_OP = 'INSERT' THEN NEW.invoice_id ELSE OLD.invoice_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM __SCHEMA__.invoices i WHERE i.id = bill AND i.status <> 'DRAFT') THEN
    RAISE EXCEPTION 'Issued bills cannot be changed' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.invoice_id <> OLD.invoice_id THEN
    RAISE EXCEPTION 'Items cannot move between bills' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS keep_issued ON __SCHEMA__.invoice_items;
CREATE TRIGGER keep_issued BEFORE INSERT OR UPDATE OR DELETE ON __SCHEMA__.invoice_items
  FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.keep_issued_items();

-- Money can never be taken past the bill, given back past the payment, or credited past the total.
-- Locking the bill first makes two desks wait for each other.
CREATE OR REPLACE FUNCTION __SCHEMA__.payment_fits() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM __SCHEMA__.invoices i WHERE i.id = NEW.invoice_id AND i.status = 'ISSUED' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only an issued bill can be paid' USING ERRCODE = 'P0001'; END IF;
  IF NEW.amount > (SELECT t.balance FROM __SCHEMA__.bill_totals t WHERE t.invoice_id = NEW.invoice_id) THEN
    RAISE EXCEPTION 'More than the bill' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payment_fits ON __SCHEMA__.payments;
CREATE TRIGGER payment_fits BEFORE INSERT ON __SCHEMA__.payments FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.payment_fits();

CREATE OR REPLACE FUNCTION __SCHEMA__.refund_fits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  paid NUMERIC;
  bill UUID;
BEGIN
  SELECT p.amount, p.invoice_id INTO paid, bill FROM __SCHEMA__.payments p WHERE p.id = NEW.payment_id;
  PERFORM 1 FROM __SCHEMA__.invoices i WHERE i.id = bill FOR UPDATE;
  IF NEW.amount + COALESCE((SELECT SUM(r.amount) FROM __SCHEMA__.payment_refunds r WHERE r.payment_id = NEW.payment_id), 0) > paid THEN
    RAISE EXCEPTION 'More than the payment' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS refund_fits ON __SCHEMA__.payment_refunds;
CREATE TRIGGER refund_fits BEFORE INSERT ON __SCHEMA__.payment_refunds FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.refund_fits();

CREATE OR REPLACE FUNCTION __SCHEMA__.credit_fits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bill_total NUMERIC;
BEGIN
  SELECT i.invoice_total INTO bill_total FROM __SCHEMA__.invoices i WHERE i.id = NEW.invoice_id AND i.status = 'ISSUED' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only an issued bill can be credited' USING ERRCODE = 'P0001'; END IF;
  IF NEW.amount + COALESCE((SELECT SUM(c.amount) FROM __SCHEMA__.invoice_credit_notes c WHERE c.invoice_id = NEW.invoice_id), 0) > bill_total THEN
    RAISE EXCEPTION 'More than the bill' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS credit_fits ON __SCHEMA__.invoice_credit_notes;
CREATE TRIGGER credit_fits BEFORE INSERT ON __SCHEMA__.invoice_credit_notes FOR EACH ROW EXECUTE FUNCTION __SCHEMA__.credit_fits();

INSERT INTO __SCHEMA__.schema_migration (version)
VALUES ('013_billing_safety')
ON CONFLICT (version) DO NOTHING;
