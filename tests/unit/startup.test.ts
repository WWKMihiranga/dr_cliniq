import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { settingsProblems } from '@/server/startup';

it('a live site refuses to start with unsafe settings', () => {
  const good = {
    NODE_ENV: 'production',
    SECRET_KEY: randomBytes(32).toString('hex'),
    BACKUP_KEY: randomBytes(32).toString('hex'),
    APP_URL: 'https://app.example.com',
    DATABASE_URL: 'postgresql://clinic_app:x@db/d',
    OWNER_DATABASE_URL: 'postgresql://clinic_owner:y@db/d',
  } as NodeJS.ProcessEnv;
  expect(settingsProblems(good)).toEqual([]);
  expect(settingsProblems({ ...good, APP_URL: 'http://localhost:3000' })).toEqual([]);
  for (const bad of [
    { SECRET_KEY: '' },
    { SECRET_KEY: 'a'.repeat(64) },
    { BACKUP_KEY: 'abc' },
    { BACKUP_KEY: good.SECRET_KEY },
    { APP_URL: 'http://app.example.com' },
    { APP_URL: 'https://app.example.com/' },
    { APP_URL: undefined },
    { DATABASE_URL: undefined },
    { DATABASE_URL: good.OWNER_DATABASE_URL },
    { OWNER_DATABASE_URL: 'postgresql://clinic_owner:change-me-owner@db/d' },
    { SMTP_URL: 'smtp://x' },
  ])
    expect(settingsProblems({ ...good, ...bad } as NodeJS.ProcessEnv).length, JSON.stringify(bad)).toBeGreaterThan(0);
});
