import 'server-only';
import { strToU8, Zip, ZipDeflate } from 'fflate';
import { type Kysely, sql } from 'kysely';
import { brand } from '@/config/brand';
import { type Cell, csvCell } from '@/lib/reports';
import { showStamp, TZ } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, db } from '../db';
import { UserError } from '../errors';

/** Everything the clinic owns, in the order a person would look for it. Counters and link secrets are left out. */
export const EXPORT: [table: string, name: string][] = [
  ['patients', 'patients'],
  ['patient_contacts', 'patient-phones'],
  ['appointments', 'bookings'],
  ['queue_entries', 'queue'],
  ['queue_events', 'queue-history'],
  ['doctors', 'doctors'],
  ['doctor_user_links', 'doctor-sign-ins'],
  ['schedule_templates', 'weekly-schedules'],
  ['consultation_sessions', 'sessions'],
  ['clinical_encounters', 'visit-notes'],
  ['encounter_vitals', 'readings'],
  ['clinical_addenda', 'later-notes'],
  ['prescriptions', 'prescriptions'],
  ['prescription_items', 'prescription-medicines'],
  ['patient_allergy_status', 'allergy-status'],
  ['patient_allergies', 'allergies'],
  ['patient_medical_history', 'long-term-notes'],
  ['invoices', 'bills'],
  ['invoice_items', 'bill-items'],
  ['payments', 'payments'],
  ['payment_refunds', 'money-given-back'],
  ['invoice_credit_notes', 'credit-notes'],
  ['billing_services', 'prices'],
  ['billing_settings', 'bill-settings'],
  ['clinic_profile', 'clinic'],
  ['notification_settings', 'sms-settings'],
  ['notification_templates', 'sms-texts'],
  ['notification_outbox', 'sms-history'],
  ['notification_delivery_events', 'sms-delivery'],
  ['billing_audit_events', 'money-history'],
  ['clinical_audit_events', 'record-access-history'],
];
/** Not useful outside the system, or secret. A test fails when a new table is in neither list. */
export const LEFT_OUT = [
  'schema_migration',
  'doctor_reg_seq',
  'patient_reg_seq',
  'appointment_reg_seq',
  'billing_sequences',
  'patient_idempotency',
  'appointment_idempotency',
  'appointment_tracking_tokens',
  'bill_totals',
];
const HIDDEN = new Set([
  'payload_ciphertext',
  'recipient_e164_hash',
  'request_key',
  'request_hash',
  'idempotency_key',
  'dedupe_key',
  'claimed_by',
  'claimed_until',
]);

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'medium' });
function plainCell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return clock.format(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return typeof v === 'number' ? v : String(v);
}

async function* rowsOf(tx: Kysely<Database>, schema: string, table: string): AsyncGenerator<Record<string, unknown>[]> {
  await sql`DECLARE all_rows NO SCROLL CURSOR FOR SELECT * FROM ${sql.table(`${schema}.${table}`)}`.execute(tx);
  for (;;) {
    const { rows } = await sql<Record<string, unknown>>`FETCH 1000 FROM all_rows`.execute(tx);
    if (rows.length) yield rows;
    if (rows.length < 1000) break;
  }
  await sql`CLOSE all_rows`.execute(tx);
}

/** A zip of spreadsheets, sent as it is made, so a large clinic never fills the server's memory. One moment in time. */
export function exportClinic(user: ClinicUser): ReadableStream<Uint8Array> {
  if (user.role !== 'MANAGER') throw new UserError('Only a manager can download the clinic’s data.');
  let stopped = false;
  let pull = () => {};
  return new ReadableStream<Uint8Array>(
    {
      start(out) {
        const zip = new Zip((error, data, final) => {
          if (stopped) return;
          if (error) {
            stopped = true;
            out.error(error);
          } else {
            out.enqueue(data);
            if (final) out.close();
          }
        });
        const room = async () => {
          while (!stopped && (out.desiredSize ?? 0) <= 0) {
            await new Promise<void>((done) => {
              pull = done;
              setTimeout(done, 500);
            });
          }
          if (stopped) throw new Error('stopped');
        };
        const write = async (name: string, parts: AsyncIterable<string> | Iterable<string>) => {
          const file = new ZipDeflate(name, { level: 6 });
          zip.add(file);
          for await (const p of parts) {
            file.push(strToU8(p));
            await room();
          }
          file.push(new Uint8Array(0), true);
        };
        const work = async () => {
          await clinicDb(user.schema)
            .transaction()
            .setIsolationLevel('repeatable read')
            .execute(async (tx) => {
              const names = new Map<string, string>();
              const people = await db()
                .selectFrom('memberships as m')
                .innerJoin('users as u', 'u.id', 'm.user_id')
                .select(['u.id', 'u.name', 'u.email', 'm.role', 'm.active'])
                .where('m.tenant_id', '=', user.tenantId)
                .execute();
              for (const p of people) names.set(p.id, p.name);
              for (const d of await tx.selectFrom('doctors').select(['id', 'display_name']).execute()) names.set(d.id, d.display_name);
              for (const p of await tx.selectFrom('patients').select(['id', 'full_name']).execute()) names.set(p.id, p.full_name);
              await write('read-me.txt', [
                `${user.clinicName}\r\nAll clinic data, ${showStamp(new Date())}, downloaded by ${user.name}.\r\n\r\nEach file opens in Excel or any spreadsheet program. Times are Sri Lanka time.\r\n\r\nThese files hold medical records. Keep them somewhere only you can open, and delete them when you no longer need them.\r\n\r\nThis copy is for reading and keeping. ${brand.name} makes separate full backups that can be put back into the system.\r\n`,
              ]);
              await write('staff.csv', [
                `﻿name,email,job,active\r\n`,
                ...people.map((p) => `${[p.name, p.email, p.role, p.active ? 'yes' : 'no'].map(csvCell).join(',')}\r\n`),
              ]);
              for (const [table, name] of EXPORT) {
                const { rows: shape } = await sql<{
                  c: string;
                }>`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = ${user.schema} AND table_name = ${table} ORDER BY ordinal_position`.execute(
                  tx,
                );
                const columns = shape.map((s) => s.c).filter((c) => !HIDDEN.has(c));
                // A person's name beside each code, so the file can be read without looking anything up.
                const named = columns.filter((c) => /^(patient_id|doctor_id|user_id|actor_id|author_id)$|_by$/.test(c));
                const head = [...columns, ...named.map((c) => `${c.replace(/_id$/, '')}_name`)];
                await write(
                  `${name}.csv`,
                  (async function* () {
                    yield `﻿${head.map(csvCell).join(',')}\r\n`;
                    for await (const rows of rowsOf(tx, user.schema, table))
                      yield rows
                        .map(
                          (r) =>
                            `${[...columns.map((c) => plainCell(r[c])), ...named.map((c) => names.get(String(r[c] ?? '')) ?? null)].map(csvCell).join(',')}\r\n`,
                        )
                        .join('');
                  })(),
                );
              }
            });
          zip.end();
        };
        work().catch((error) => {
          if (stopped) return;
          stopped = true;
          console.error('Clinic download failed:', error instanceof Error ? error.message : error);
          out.error(new Error('The download stopped. Please try again.'));
        });
      },
      pull() {
        pull();
      },
      cancel() {
        stopped = true;
        pull();
      },
    },
    { highWaterMark: 16 },
  );
}

export const noteExport = (user: ClinicUser) =>
  audit({ actorId: user.userId, tenantId: user.tenantId, action: 'clinic.data_downloaded', targetType: 'clinic', targetId: user.tenantId });

export async function exportHistory(user: ClinicUser) {
  return db()
    .selectFrom('audit_log as l')
    .leftJoin('users as u', 'u.id', 'l.actor_id')
    .select(['l.id', 'l.created_at', 'u.name'])
    .where('l.tenant_id', '=', user.tenantId)
    .where('l.action', '=', 'clinic.data_downloaded')
    .orderBy('l.id', 'desc')
    .limit(10)
    .execute();
}
