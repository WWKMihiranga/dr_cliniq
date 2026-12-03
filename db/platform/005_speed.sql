-- A patient's or clinic's history is read by what it is about, newest first.
CREATE INDEX IF NOT EXISTS audit_log_target_idx ON platform.audit_log (tenant_id, target_type, target_id, id DESC);
-- Two requests from the same email or clinic name are shown side by side.
CREATE INDEX IF NOT EXISTS registrations_email_idx ON platform.registrations (email);
