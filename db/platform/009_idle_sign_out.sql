-- Signs a person out after a stretch with nothing done, on top of the 12-hour limit.
-- Sign-ins open when this runs count as active from now.
ALTER TABLE platform.sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
