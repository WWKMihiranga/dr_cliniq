import { migrateAll } from '../src/server/db/migrate';

const url = process.env.OWNER_DATABASE_URL;
if (!url) throw new Error('OWNER_DATABASE_URL is missing. Run: npm run setup');
const result = await migrateAll(url);
console.log(`Platform: ${result.platform.length ? result.platform.join(', ') : 'up to date'}`);
console.log(`Clinics checked: ${result.clinics}`);
