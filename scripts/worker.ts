import pg from 'pg';
import { backupDue, planDaily, tidyBackups } from '../src/server/backup/run';
import { db } from '../src/server/db';
import { assertSettings } from '../src/server/startup';
import { closeForgotten, tidy } from '../src/server/worker/closer';
import { sendDue } from '../src/server/worker/sender';

assertSettings();
let running = true;
let wake = () => {};
let wakeBackup = () => {};
const pause = (ms: number) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    wake = () => {
      clearTimeout(t);
      done();
    };
  });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    running = false;
    wake();
    wakeBackup();
  });
}

async function every(ms: number, name: string, work: () => Promise<unknown>) {
  while (running) {
    await work().catch((error) => console.error(`${name} failed:`, error instanceof Error ? error.message : error));
    const until = Date.now() + ms;
    while (running && Date.now() < until) await new Promise((r) => setTimeout(r, Math.min(1000, until - Date.now())));
  }
}

/** New messages wake the sender at once; the 5 second check is the safety net. */
async function listen() {
  while (running) {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
    try {
      await client.connect();
      client.on('notification', (m) => (m.channel === 'backup_due' ? wakeBackup() : wake()));
      await client.query('LISTEN sms_due');
      await client.query('LISTEN backup_due');
      await new Promise<void>((done) => {
        client.once('error', () => done());
        client.once('end', () => done());
        const check = setInterval(() => {
          if (!running) {
            clearInterval(check);
            done();
          }
        }, 1000);
      });
    } catch {}
    await client.end().catch(() => {});
    if (running) await new Promise((r) => setTimeout(r, 2000));
  }
}

async function send() {
  while (running) {
    const n = await sendDue().catch((error) => {
      console.error('Sender failed:', error instanceof Error ? error.message : error);
      return 0;
    });
    if (running && n === 0) await pause(5000);
  }
}

async function backups() {
  while (running) {
    await planDaily().catch((error) => console.error('Planning the daily backup failed:', error instanceof Error ? error.message : error));
    const result = await backupDue().catch((error) => {
      console.error('Backup failed:', error instanceof Error ? error.message : error);
      return 'failed' as const;
    });
    if (result === 'made') console.log('Backup made and read back.');
    if (running && result !== 'made')
      await new Promise<void>((done) => {
        const t = setTimeout(done, 30_000);
        wakeBackup = () => {
          clearTimeout(t);
          done();
        };
      });
  }
}

const beat = () =>
  db()
    .insertInto('workers')
    .values({ name: 'main', seen_at: new Date() })
    .onConflict((oc) => oc.column('name').doUpdateSet({ seen_at: new Date() }))
    .execute();

console.log('Worker ready: sending SMS, closing finished sessions and making backups.');
await Promise.all([
  send(),
  listen(),
  backups(),
  every(86_400_000, 'Old backups', tidyBackups),
  every(60_000, 'Closing sessions', closeForgotten),
  every(20_000, 'Heartbeat', beat),
  every(86_400_000, 'Tidying', tidy),
]);
process.exit(0);
