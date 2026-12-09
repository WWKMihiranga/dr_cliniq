-- A short code asked for before a password is changed from My account. One live code per person.
CREATE TABLE IF NOT EXISTS platform.password_codes (
  user_id UUID PRIMARY KEY REFERENCES platform.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  tries SMALLINT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
