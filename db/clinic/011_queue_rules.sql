-- At most one patient is called or with the doctor in a session, whoever presses the button.
CREATE UNIQUE INDEX IF NOT EXISTS queue_entries_one_active_uidx
  ON __SCHEMA__.queue_entries (session_id)
  WHERE state IN ('CALLED', 'IN_SERVICE');

INSERT INTO __SCHEMA__.schema_migration (version)
VALUES ('011_queue_rules')
ON CONFLICT (version) DO NOTHING;
