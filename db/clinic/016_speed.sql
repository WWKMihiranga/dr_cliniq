-- Measured on a three-year sample clinic (20,000 patients, 25,000 bookings, 22,000 bills).

-- Bill totals: each kind of money is added up once and joined, instead of three lookups per bill.
-- A single bill still uses the indexes, because the bill's id reaches into each total.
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
  SELECT i.id AS invoice_id, i.status, i.invoice_total AS total,
    COALESCE(p.paid, 0) AS paid, COALESCE(r.refunded, 0) AS refunded, COALESCE(c.credited, 0) AS credited,
    i.invoice_total - COALESCE(c.credited, 0) - (COALESCE(p.paid, 0) - COALESCE(r.refunded, 0)) AS balance
  FROM __SCHEMA__.invoices i
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM __SCHEMA__.payments GROUP BY invoice_id) p ON p.invoice_id = i.id
  LEFT JOIN (
    SELECT x.invoice_id, SUM(y.amount) AS refunded
    FROM __SCHEMA__.payment_refunds y JOIN __SCHEMA__.payments x ON x.id = y.payment_id
    GROUP BY x.invoice_id
  ) r ON r.invoice_id = i.id
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS credited FROM __SCHEMA__.invoice_credit_notes GROUP BY invoice_id) c ON c.invoice_id = i.id
) t;

-- Things read by visit or by patient that had no index.
CREATE INDEX IF NOT EXISTS encounter_vitals_encounter_idx ON __SCHEMA__.encounter_vitals (encounter_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS clinical_addenda_encounter_idx ON __SCHEMA__.clinical_addenda (encounter_id, created_at);
CREATE INDEX IF NOT EXISTS prescriptions_encounter_idx ON __SCHEMA__.prescriptions (encounter_id, created_at);
CREATE INDEX IF NOT EXISTS patient_medical_history_patient_idx ON __SCHEMA__.patient_medical_history (patient_id, created_at);
CREATE INDEX IF NOT EXISTS notification_outbox_patient_idx ON __SCHEMA__.notification_outbox (patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_outbox_session_idx ON __SCHEMA__.notification_outbox (session_id);
CREATE INDEX IF NOT EXISTS invoices_day_idx ON __SCHEMA__.invoices (COALESCE(issued_at, created_at));

-- Finding a person by part of a name or phone number stays quick as the clinic grows.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE INDEX IF NOT EXISTS patients_name_trgm_idx ON __SCHEMA__.patients USING gin (lower(full_name) public.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patient_contacts_number_trgm_idx ON __SCHEMA__.patient_contacts USING gin (normalized_value public.gin_trgm_ops);

INSERT INTO __SCHEMA__.schema_migration (version) VALUES ('016_speed') ON CONFLICT (version) DO NOTHING;
