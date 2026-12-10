-- When a change that affects old records was installed, so it can leave earlier history as it was.
-- 'close_unopened_sessions': the worker closes sessions nobody opened, but only those that end after this moment.
-- Only added to; no other table changes.
CREATE TABLE IF NOT EXISTS platform.release_marks (
  name TEXT PRIMARY KEY,
  since TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO platform.release_marks (name) VALUES ('close_unopened_sessions') ON CONFLICT (name) DO NOTHING;
