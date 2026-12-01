CREATE TABLE platform.sms_gateway (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  mode TEXT NOT NULL DEFAULT 'OFF' CHECK (mode IN ('OFF', 'PRACTICE', 'LIVE')),
  provider TEXT NOT NULL DEFAULT 'SMSLENZ' CHECK (provider IN ('SMSLENZ', 'TEXTLK')),
  base_url TEXT NOT NULL DEFAULT 'https://smslenz.lk',
  user_id TEXT NOT NULL DEFAULT '',
  sender_id TEXT NOT NULL DEFAULT '',
  api_key_sealed TEXT,
  timeout_seconds INTEGER NOT NULL DEFAULT 30 CHECK (timeout_seconds BETWEEN 1 AND 50),
  unit_cost NUMERIC(8,2) NOT NULL DEFAULT 0.60 CHECK (unit_cost >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);
INSERT INTO platform.sms_gateway DEFAULT VALUES;

-- Finds work for the sender across clinics. Never holds a phone number or message.
CREATE TABLE platform.sms_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  outbox_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SUBMITTED', 'DELIVERED', 'FAILED', 'UNCERTAIN', 'SKIPPED', 'CANCELLED')),
  practice BOOLEAN NOT NULL DEFAULT FALSE,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_until TIMESTAMPTZ,
  claimed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, outbox_id)
);
CREATE INDEX sms_jobs_due_idx ON platform.sms_jobs (next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX sms_jobs_tenant_idx ON platform.sms_jobs (tenant_id, created_at DESC);
CREATE TABLE platform.workers (
  name TEXT PRIMARY KEY,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX tracking_tokens_expiry_idx ON platform.tracking_tokens (expires_at);
