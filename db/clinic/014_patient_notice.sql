-- What the clinic's own notice to patients says.
ALTER TABLE __SCHEMA__.billing_settings ADD COLUMN IF NOT EXISTS privacy_contact TEXT NOT NULL DEFAULT '';
ALTER TABLE __SCHEMA__.billing_settings ADD COLUMN IF NOT EXISTS records_kept TEXT NOT NULL DEFAULT '';
INSERT INTO __SCHEMA__.schema_migration (version) VALUES ('014_patient_notice') ON CONFLICT (version) DO NOTHING;
