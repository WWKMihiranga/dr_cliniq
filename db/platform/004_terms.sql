-- Which terms each person agreed to, and when.
ALTER TABLE platform.registrations ADD COLUMN terms_version TEXT;
ALTER TABLE platform.users ADD COLUMN terms_version TEXT;
ALTER TABLE platform.users ADD COLUMN terms_accepted_at TIMESTAMPTZ;
