-- A message keeps its own masked copy of the number, so it must not stop an old number being removed from a patient.
ALTER TABLE __SCHEMA__.notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_contact_id_fkey;
ALTER TABLE __SCHEMA__.notification_outbox
  ADD CONSTRAINT notification_outbox_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES __SCHEMA__.patient_contacts(id) ON DELETE SET NULL;

INSERT INTO __SCHEMA__.schema_migration (version) VALUES ('015_contact_history') ON CONFLICT (version) DO NOTHING;
