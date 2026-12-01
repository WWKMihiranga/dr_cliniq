import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { legal, legalReady } from '@/config/legal';
import { isDate } from '@/lib/time';

const text = (f: string) => readFileSync(f, 'utf8').replace(/\s+/g, ' ');
it('the legal pages keep to the facts of the program', () => {
  expect(isDate(legal.version)).toBe(true);
  if (!legal.reviewed) expect(legalReady()).toBe(false);
  const privacy = text('src/app/privacy/page.tsx');
  // If one of these changes in the program, the notice has to change with it.
  expect(text('src/server/auth/session.ts')).toContain('const HOURS = 12;');
  expect(privacy).toContain('12 hours');
  expect(text('src/server/worker/closer.ts')).toContain("now() - interval '30 days'");
  expect(text('src/server/worker/closer.ts')).toContain("now() - interval '2 days'");
  expect(text('src/server/backup/run.ts')).toContain('|| 30)');
  expect(privacy).toContain('about 30 days');
  expect(privacy).toContain('within one month');
  expect(privacy).toContain('under 16');
});
