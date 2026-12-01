import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('.env already exists; nothing changed.');
} else {
  const secret = () => randomBytes(24).toString('hex');
  const [superuser, owner, app] = [secret(), secret(), secret()];
  const url = (user: string, password: string, db: string) => `postgresql://${user}:${password}@127.0.0.1:5440/${db}`;
  writeFileSync(
    '.env',
    [
      '# Local development only. Never commit or reuse in production.',
      `DB_SUPERUSER_PASSWORD=${superuser}`,
      `DB_OWNER_PASSWORD=${owner}`,
      `DB_APP_PASSWORD=${app}`,
      `DATABASE_URL=${url('clinic_app', app, 'kallistiq_clinic')}`,
      `OWNER_DATABASE_URL=${url('clinic_owner', owner, 'kallistiq_clinic')}`,
      `TEST_DATABASE_URL=${url('clinic_app', app, 'kallistiq_clinic_test')}`,
      `TEST_OWNER_DATABASE_URL=${url('clinic_owner', owner, 'kallistiq_clinic_test')}`,
      `SECRET_KEY=${randomBytes(32).toString('hex')}`,
      'APP_URL=http://localhost:3000',
      '# Set to 1 only behind a reverse proxy that overwrites X-Forwarded-For.',
      'TRUST_PROXY=0',
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log('Created .env with new random secrets.');
}
