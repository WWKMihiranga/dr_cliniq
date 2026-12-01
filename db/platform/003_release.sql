-- Full backups: asked for here, made by the worker.
CREATE TABLE platform.backups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('MANUAL', 'DAILY')),
  day DATE,
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'RUNNING', 'READY', 'FAILED', 'REMOVED')),
  note TEXT,
  requested_by UUID REFERENCES platform.users(id),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  file_name TEXT UNIQUE,
  size_bytes BIGINT,
  sha256 TEXT,
  clinics INTEGER,
  rows_count BIGINT,
  problem TEXT,
  downloaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status <> 'READY' OR (file_name IS NOT NULL AND sha256 IS NOT NULL AND size_bytes > 0))
);
CREATE UNIQUE INDEX backups_one_daily ON platform.backups (day) WHERE kind = 'DAILY';
CREATE UNIQUE INDEX backups_one_at_a_time ON platform.backups ((TRUE)) WHERE status = 'RUNNING';

-- One-time links for choosing a new password.
CREATE TABLE platform.password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_by UUID REFERENCES platform.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX password_resets_user_idx ON platform.password_resets (user_id);
