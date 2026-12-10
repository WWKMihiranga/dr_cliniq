-- A weekly schedule may run past midnight, such as 8 pm to 1 am: an end time
-- earlier than the start means the next day. The app keeps such a schedule to
-- 12 hours at most; only an end equal to the start stays meaningless.
ALTER TABLE __SCHEMA__.schedule_templates DROP CONSTRAINT IF EXISTS schedule_templates_check;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'schedule_templates_times_differ' AND conrelid = '__SCHEMA__.schedule_templates'::regclass
  ) THEN
    ALTER TABLE __SCHEMA__.schedule_templates ADD CONSTRAINT schedule_templates_times_differ CHECK (local_end_time <> local_start_time);
  END IF;
END $$;
