-- Pip's guide: whether the welcome was shown, and which tour sections are done.
-- Kept per person and per job, because one person can be a manager in one clinic and a doctor in another.
-- Only added to; no other table changes.
CREATE TABLE IF NOT EXISTS platform.guide_progress (
  user_id UUID NOT NULL REFERENCES platform.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('ADMIN', 'MANAGER', 'DOCTOR', 'CASHIER', 'RECEPTIONIST')),
  welcomed_at TIMESTAMPTZ NULL,
  done TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, scope)
);
