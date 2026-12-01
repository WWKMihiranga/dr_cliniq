import { migrateAll } from '@/server/db/migrate';

process.loadEnvFile('.env');
const app = process.env.TEST_DATABASE_URL;
const owner = process.env.TEST_OWNER_DATABASE_URL;
if (!app?.endsWith('_test') || !owner?.endsWith('_test')) throw new Error('Integration tests only run on the _test database');
process.env.DATABASE_URL = app;
process.env.OWNER_DATABASE_URL = owner;
await migrateAll(owner);
