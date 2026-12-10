import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import pg from 'pg';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { doctor as doctorRule, patient as patientRule } from '@/lib/clinic-validation';
import { gateway as gatewayRule, smsSettings } from '@/lib/sms-validation';
import { addDays, today } from '@/lib/time';
import type { ClinicUser } from '@/server/auth/session';
import { cancelBooking, createBooking, getBooking, moveBooking } from '@/server/clinic/bookings';
import { catalog, createDoctor } from '@/server/clinic/doctors';
import { createPatient } from '@/server/clinic/patients';
import { cancelSession, getSession } from '@/server/clinic/sessions';
import { clinicDb, db } from '@/server/db';
import { UserError } from '@/server/errors';
import { approveRegistration } from '@/server/platform/clinics';
import { followLink, makeLink } from '@/server/queue/links';
import { streamSession } from '@/server/queue/live';
import { board, callNext, checkIn, closeSession, moveEntry, moveSession, track } from '@/server/queue/queue';
import { readGateway, saveGateway, setClinicSms } from '@/server/sms/gateway';
import { getMessage, listMessages, retryMessage, saveSettings } from '@/server/sms/outbox';
import { closeForgotten } from '@/server/worker/closer';
import { backoff, sendDue } from '@/server/worker/sender';

const run = randomUUID().slice(0, 8);
let a: ClinicUser;
let b: ClinicUser;
let adminId = '';
let n = 1000 + Math.floor(Math.random() * 7000);
const failed = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'rejected').map((x) => (x as PromiseRejectedResult).reason);

async function clinic(label: string): Promise<ClinicUser> {
  const reg = await db()
    .insertInto('registrations')
    .values({
      clinic_name: `${label} ${run}`,
      owner_name: 'Owner',
      email: `${label.toLowerCase()}_${run}@example.com`,
      mobile: '+94771234567',
      address: 'x road',
      password_hash: 'x',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await approveRegistration(reg.id, adminId);
  const t = await db()
    .selectFrom('registrations as r')
    .innerJoin('tenants as t', 't.id', 'r.tenant_id')
    .innerJoin('memberships as m', 'm.tenant_id', 't.id')
    .select(['t.id', 't.schema_name', 'm.user_id'])
    .where('r.id', '=', reg.id)
    .executeTakeFirstOrThrow();
  return {
    sessionId: '',
    userId: t.user_id,
    name: 'Owner',
    email: '',
    mfaState: 'DONE',
    role: 'MANAGER',
    tenantId: t.id,
    clinicName: `${label} Clinic`,
    schema: t.schema_name,
  };
}
async function doc(u: ClinicUser) {
  const [s, q] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  return createDoctor(
    u,
    doctorRule.parse({ fullName: `Dr ${randomUUID().slice(0, 6)}`, specializationId: s[0]!.id, qualificationId: q[0]!.id, contactNumber: '0771234567' }),
  );
}
/** A session on any day, set directly so the tests pass at any hour. */
async function ses(u: ClinicUser, day = today(), opts: { ended?: boolean } = {}) {
  const id = randomUUID();
  const [from, to] = opts.ended ? ['-3 hours', '-1 hour'] : ['-1 hour', '3 hours'];
  await clinicDb(u.schema)
    .insertInto('consultation_sessions')
    .values({
      id,
      doctor_id: await doc(u),
      local_date: day,
      start_at: sql`now() + ${from}::interval` as never,
      end_at: sql`now() + ${to}::interval` as never,
      timezone: 'Asia/Colombo',
      capacity: 30,
      expected_duration_minutes: 10,
      created_by: u.userId,
    })
    .execute();
  return id;
}
const pat = (u: ClinicUser, phone?: string) =>
  createPatient(
    u,
    patientRule.parse({ fullName: `Pat ${randomUUID().slice(0, 8)}`, phone: phone ?? `07712${String(n++).padStart(4, '0')}1`.slice(0, 10) }),
    randomUUID(),
  );
const bk = (u: ClinicUser, patientId: string, sessionId: string) => createBooking(u, { patientId, sessionId, source: 'PHONE', notes: null, key: randomUUID() });
async function people(u: ClinicUser, s: string, count: number) {
  const ids = [];
  for (let i = 0; i < count; i++) ids.push(await bk(u, await pat(u), s));
  return ids;
}
const entryOf = async (u: ClinicUser, booking: string) =>
  (await clinicDb(u.schema).selectFrom('queue_entries').selectAll().where('appointment_id', '=', booking).executeTakeFirstOrThrow())!;
const sms = async (u: ClinicUser, appointmentId: string) => (await listMessages(u.schema, { appointmentId })).items;
const mode = (m: 'OFF' | 'PRACTICE' | 'LIVE', extra = {}) =>
  saveGateway(adminId, gatewayRule.parse({ mode: m, provider: 'SMSLENZ', baseUrl: 'https://smslenz.lk', timeout: '5', unitCost: '0.60', ...extra }));
const everything = smsSettings.parse({ enabled: 'on', booking: 'on', cancellation: 'on', move: 'on', turn: 'on', delay: 'on', threshold: '2' });
async function drain() {
  while ((await sendDue(20)) > 0);
}

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `q_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  adminId = u.id;
  await db().updateTable('sms_jobs').set({ status: 'CANCELLED' }).where('status', '=', 'PENDING').execute();
  a = await clinic('Qa');
  b = await clinic('Qb');
});

describe('the queue', () => {
  it('runs a visit from arriving to finished', async () => {
    const s = await ses(a);
    const [one, two] = await people(a, s, 2);
    await checkIn(a, two!);
    await checkIn(a, one!);
    await expect(callNext(a, s)).rejects.toThrow('Open the session');
    await moveSession(a, s, 'open');
    await callNext(a, s);
    expect((await board(a.schema, s)).now?.appointment_id).toBe(one);
    await expect(callNext(a, s)).rejects.toBeInstanceOf(UserError);
    const e = await entryOf(a, one!);
    await moveEntry(a, e.id, 'recall');
    await moveEntry(a, e.id, 'start');
    await expect(moveEntry(a, e.id, 'skip')).rejects.toBeInstanceOf(UserError);
    await expect(closeSession(a, s)).rejects.toThrow('current patient');
    await moveEntry(a, e.id, 'finish');
    await callNext(a, s);
    const e2 = await entryOf(a, two!);
    await moveEntry(a, e2.id, 'skip', 'Went out');
    await moveEntry(a, e2.id, 'restore');
    expect((await board(a.schema, s)).waiting).toHaveLength(1);
    await expect(cancelBooking(a, two!, 'too late')).rejects.toThrow('arrived');
    await closeSession(a, s);
    expect((await entryOf(a, two!)).state).toBe('NO_SHOW');
    await expect(moveSession(a, s, 'open')).rejects.toThrow('cannot be opened again');
    await expect(checkIn(a, two!)).rejects.toBeInstanceOf(UserError);
  });
  it('calls one person when two desks press Call next together', async () => {
    const s = await ses(a);
    for (const p of await people(a, s, 4)) await checkIn(a, p);
    await moveSession(a, s, 'open');
    expect(failed(await Promise.allSettled([callNext(a, s), callNext(a, s), callNext(a, s)]))).toHaveLength(2);
    const active = await clinicDb(a.schema)
      .selectFrom('queue_entries')
      .select('id')
      .where('session_id', '=', s)
      .where('state', 'in', ['CALLED', 'IN_SERVICE'])
      .execute();
    expect(active).toHaveLength(1);
    const other = (await board(a.schema, s)).waiting[0]!;
    await expect(clinicDb(a.schema).updateTable('queue_entries').set({ state: 'CALLED' }).where('id', '=', other.id).execute()).rejects.toThrow('one_active');
  });
  it('checks in once for a double tap, and only on the day', async () => {
    const s = await ses(a);
    const [p] = await people(a, s, 1);
    await Promise.all([checkIn(a, p!), checkIn(a, p!)]);
    const events = await clinicDb(a.schema)
      .selectFrom('queue_events')
      .select('id')
      .where('appointment_id', '=', p!)
      .where('event_type', '=', 'CHECKED_IN')
      .execute();
    expect(events).toHaveLength(1);
    const later = await ses(a, addDays(today(), 2));
    const [q] = await people(a, later, 1);
    await expect(checkIn(a, q!)).rejects.toThrow('This booking is for');
    await expect(moveSession(a, later, 'open')).rejects.toThrow('This session is on');
  });
  it('survives arriving, calling, booking and cancelling at the same time', async () => {
    const s = await ses(a);
    const ids = await people(a, s, 6);
    await moveSession(a, s, 'open');
    await checkIn(a, ids[0]!);
    const extra = await pat(a);
    const r = await Promise.allSettled([
      ...ids.slice(1).map((id, i) => (i % 2 ? checkIn(a, id) : cancelBooking(a, id, 'not coming'))),
      callNext(a, s),
      bk(a, extra, s),
      checkIn(a, ids[1]!),
    ]);
    for (const e of failed(r)) expect(e).toBeInstanceOf(UserError);
  });
  it('keeps clinics apart', async () => {
    const s = await ses(a);
    const [p] = await people(a, s, 1);
    await expect(checkIn(b, p!)).rejects.toThrow('could not be found');
    await expect(callNext(b, s)).rejects.toThrow('could not be found');
    await expect(moveEntry(b, (await entryOf(a, p!)).id, 'hold')).rejects.toThrow('could not be found');
    await expect(makeLink(b, p!)).rejects.toBeInstanceOf(UserError);
  });
  it('wakes open screens when it changes', async () => {
    const s = await ses(a);
    const [p] = await people(a, s, 1);
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query('LISTEN queue_changed');
    const heard: (string | undefined)[] = [];
    c.on('notification', (m) => heard.push(m.payload));
    await checkIn(a, p!);
    await vi.waitFor(() => expect(heard).toContain(s));
    await c.end();
  });
});

describe('forgotten sessions', () => {
  it('end when nobody is left, wait while someone is there, and always end after the day', async () => {
    const [empty, busy, old] = [await ses(a), await ses(a), await ses(a)];
    const [p1] = await people(a, empty, 1);
    const [p2] = await people(a, busy, 1);
    const [p3, p4] = await people(a, old, 2);
    for (const s of [empty, busy, old]) await moveSession(a, s, 'open');
    await checkIn(a, p2!);
    await checkIn(a, p3!);
    await checkIn(a, p4!);
    await callNext(a, old);
    await moveEntry(a, (await entryOf(a, p3!)).id, 'start');
    const c = clinicDb(a.schema);
    await c
      .updateTable('consultation_sessions')
      .set({ start_at: sql`now() - interval '3 hours'` as never, end_at: sql`now() - interval '1 hour'` as never })
      .where('id', 'in', [empty, busy, old])
      .execute();
    await c
      .updateTable('consultation_sessions')
      .set({ local_date: addDays(today(), -1), start_at: sql`now() - interval '27 hours'` as never, end_at: sql`now() - interval '25 hours'` as never })
      .where('id', '=', old)
      .execute();
    await Promise.all([closeForgotten(), closeForgotten()]);
    const status = async (id: string) => (await getSession(a, id))!.status;
    expect([await status(empty), await status(busy), await status(old)]).toEqual(['CLOSED', 'OPEN', 'CLOSED']);
    expect([(await entryOf(a, p1!)).state, (await entryOf(a, p3!)).state, (await entryOf(a, p4!)).state]).toEqual(['NO_SHOW', 'COMPLETED', 'NO_SHOW']);
  });
});

describe('sessions nobody opened', () => {
  it('past midnight, wait until the day it ended is over', async () => {
    const night = await ses(a);
    const [p] = await people(a, night, 1);
    await moveSession(a, night, 'open');
    await checkIn(a, p!);
    // Began last night, just ended today: someone is still waiting, so it stays open today.
    await clinicDb(a.schema)
      .updateTable('consultation_sessions')
      .set({ local_date: addDays(today(), -1), start_at: sql`now() - interval '6 hours'` as never, end_at: sql`now() - interval '1 minute'` as never })
      .where('id', '=', night)
      .execute();
    await closeForgotten();
    expect((await getSession(a, night))!.status).toBe('OPEN');
  });
  it('end like forgotten ones, but only those that ended after the rule was installed', async () => {
    const c = clinicDb(a.schema);
    await db()
      .updateTable('release_marks')
      .set({ since: sql`now() - interval '2 hours'` as never })
      .where('name', '=', 'close_unopened_sessions')
      .execute();
    const [recent, waiting, older] = [await ses(a), await ses(a), await ses(a)];
    const [p1] = await people(a, recent, 1);
    const [p2] = await people(a, waiting, 1);
    const [p3] = await people(a, older, 1);
    await checkIn(a, p2!);
    await c
      .updateTable('consultation_sessions')
      .set({ start_at: sql`now() - interval '3 hours'` as never, end_at: sql`now() - interval '1 hour'` as never })
      .where('id', 'in', [recent, waiting])
      .execute();
    await c
      .updateTable('consultation_sessions')
      .set({ start_at: sql`now() - interval '5 hours'` as never, end_at: sql`now() - interval '3 hours'` as never })
      .where('id', '=', older)
      .execute();
    await closeForgotten();
    const status = async (id: string) => (await getSession(a, id))!.status;
    expect([await status(recent), await status(waiting), await status(older)]).toEqual(['CLOSED', 'SCHEDULED', 'SCHEDULED']);
    expect([(await entryOf(a, p1!)).state, (await entryOf(a, p2!)).state, (await entryOf(a, p3!)).state]).toEqual(['NO_SHOW', 'WAITING', 'RESERVED']);
    const event = await c
      .selectFrom('queue_events')
      .select('payload')
      .where('session_id', '=', recent)
      .where('event_type', '=', 'SESSION_CLOSED')
      .executeTakeFirstOrThrow();
    expect(event.payload).toMatchObject({ automatic: true, neverOpened: true });
  });
});

describe('live screens', () => {
  it('keep listening when an older stream for the same session ends late', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
    try {
      const live = (globalThis as { __live?: { listeners: Map<string, Set<unknown>> } }).__live;
      const id = randomUUID();
      const first = new AbortController();
      streamSession(id, first.signal);
      vi.advanceTimersByTime(10 * 60_000 + 10); // closes itself so the browser checks access again
      const second = new AbortController();
      streamSession(id, second.signal); // the browser comes back
      first.abort(); // the old request is torn down afterwards
      expect(live?.listeners.get(id)?.size).toBe(1);
      second.abort();
      expect(live?.listeners.has(id)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the patient’s page', () => {
  it('shows numbers and never a name or phone', async () => {
    const s = await ses(a);
    const ids = await people(a, s, 3);
    for (const p of ids) await checkIn(a, p);
    await moveSession(a, s, 'open');
    await callNext(a, s);
    const token = (await makeLink(a, ids[2]!)).split('/').pop()!;
    const t = (await track(token))!;
    expect([t.number, t.serving, t.ahead, t.state]).toEqual([3, 1, 1, 'WAITING']);
    expect(t.wait).toEqual([16, 25]);
    const text = JSON.stringify(t);
    const p = (await getBooking(a, ids[2]!))!;
    for (const secret of [p.full_name, p.patient_number, p.booking_reference, '+9477', a.schema, ids[2]!]) expect(text).not.toContain(secret);
  });
  it('keeps earlier links working, stores only hashes, and ends with the booking', async () => {
    const s = await ses(a);
    const [p] = await people(a, s, 1);
    const [l1, l2] = [(await makeLink(a, p!)).split('/').pop()!, (await makeLink(a, p!)).split('/').pop()!];
    expect(await track(l1)).not.toBeNull();
    expect(await track(l2)).not.toBeNull();
    const stored = await db().selectFrom('tracking_tokens').select('token_hash').execute();
    expect(JSON.stringify(stored)).not.toContain(l1);
    await cancelBooking(a, p!, 'not coming');
    expect(await track(l1)).toBeNull();
    for (const bad of ['', 'x', l1.slice(1), `${'a'.repeat(43)}`, "' OR 1=1 --"]) expect(await followLink(bad)).toBeNull();
  });
});

describe('messages', () => {
  beforeEach(async () => {
    await drain();
    await mode('PRACTICE');
    await setClinicSms(adminId, a.tenantId, true);
    await saveSettings(a, everything);
  });

  it('are written with the booking and sent in practice without the network', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const id = await bk(a, await pat(a), await ses(a));
    let [m] = await sms(a, id);
    expect(m!.status).toBe('PENDING');
    await drain();
    [m] = await sms(a, id);
    expect([m!.status, m!.provider_name]).toEqual(['SUBMITTED', 'practice']);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    const full = (await getMessage(a, m!.id))!;
    const { open } = await import('@/server/auth/crypto');
    const { message } = JSON.parse(open(full.payload_ciphertext!));
    expect(message).toMatch(/^Qa Clinic: Your appointment is confirmed/);
    const token = /track\/([\w-]{43})/.exec(message)![1]!;
    expect(await track(token)).not.toBeNull();
    expect(full.payload_ciphertext).not.toContain('track');
  });
  it('say why when nothing is sent', async () => {
    const why = async (phone?: string) => (await sms(a, await bk(a, await pat(a, phone), await ses(a))))[0];
    expect((await why('0112345678'))!.error_category).toBe('NO_MOBILE');
    await setClinicSms(adminId, a.tenantId, false);
    expect((await why())!.error_category).toBe('CLINIC_OFF');
    await mode('OFF');
    expect((await why())!.error_category).toBe('PLATFORM_OFF');
    await mode('PRACTICE');
    await setClinicSms(adminId, a.tenantId, true);
    await saveSettings(a, { ...everything, booking: false });
    expect(await why()).toBeUndefined();
  });
  it('follow moving, cancelling and a cancelled session', async () => {
    const [s1, s2] = [await ses(a), await ses(a, addDays(today(), 1))];
    const id = await bk(a, await pat(a), s1);
    const moved = await moveBooking(a, { id, sessionId: s2, reason: null, key: randomUUID() });
    expect((await sms(a, id)).map((m) => m.status)).toEqual(['CANCELLED']);
    expect((await sms(a, moved)).map((m) => m.event_type)).toEqual(['RESCHEDULE']);
    await cancelBooking(a, moved, 'not coming');
    expect((await sms(a, moved)).map((m) => `${m.event_type} ${m.status}`).sort()).toEqual(['CANCELLATION PENDING', 'RESCHEDULE CANCELLED']);
    const s3 = await ses(a, addDays(today(), 3));
    await clinicDb(a.schema)
      .updateTable('consultation_sessions')
      .set({ start_at: sql`now() + interval '3 days'` as never, end_at: sql`now() + interval '75 hours'` as never })
      .where('id', '=', s3)
      .execute();
    const x = await bk(a, await pat(a), s3);
    await cancelSession(a, s3, 'Doctor {{clinicName}} is ill');
    await drain();
    const m = (await sms(a, x)).find((r) => r.event_type === 'CANCELLATION')!;
    const { open } = await import('@/server/auth/crypto');
    expect(JSON.parse(open((await getMessage(a, m.id))!.payload_ciphertext!)).message).toContain('Reason: Doctor {{clinicName}} is ill.');
  });
  it('tell only the next few, once', async () => {
    const s = await ses(a);
    const ids = await people(a, s, 6);
    for (const p of ids) await checkIn(a, p);
    await moveSession(a, s, 'open');
    await callNext(a, s);
    const turn = async () => Promise.all(ids.map(async (p) => (await sms(a, p)).filter((m) => m.event_type === 'APPROACHING_TURN').length));
    expect(await turn()).toEqual([0, 1, 1, 1, 0, 0]);
    const e = await entryOf(a, ids[0]!);
    await moveEntry(a, e.id, 'start');
    await moveEntry(a, e.id, 'finish');
    await callNext(a, s);
    expect(await turn()).toEqual([0, 1, 1, 1, 1, 0]);
  });
  it('announce every delay, also a second one the same day, and drop it once the doctor arrives', async () => {
    const s = await ses(a);
    const [p] = await people(a, s, 1);
    await moveSession(a, s, 'delay', { reason: 'Held up', hint: '10.30' });
    await moveSession(a, s, 'delay', { reason: 'Still held up' });
    expect((await sms(a, p!)).filter((m) => m.event_type === 'SESSION_DELAY')).toHaveLength(2);
    await moveSession(a, s, 'open');
    await drain();
    expect((await sms(a, p!)).filter((m) => m.event_type === 'SESSION_DELAY').map((m) => m.status)).toEqual(['CANCELLED', 'CANCELLED']);
  });
  it('are sent once by two senders at the same time', async () => {
    for (const p of await people(a, await ses(a), 8)) expect((await sms(a, p))[0]!.status).toBe('PENDING');
    const sent: string[] = [];
    const slow = async (x: { to: string; message: string }) => {
      sent.push(x.message);
      await new Promise((r) => setTimeout(r, 40));
      return { result: 'ACCEPTED' as const, id: 'x', cost: 0 };
    };
    await Promise.all([sendDue(20, slow), sendDue(20, slow), sendDue(20, slow)]);
    expect(sent.length).toBe(8);
    expect(new Set(sent).size).toBe(8);
  });
  it('are not repeated after a crash halfway; a person decides', async () => {
    const [p] = await people(a, await ses(a), 1);
    const m = (await sms(a, p!))[0]!;
    await clinicDb(a.schema)
      .updateTable('notification_outbox')
      .set({ claimed_by: 'dead', claimed_until: new Date(Date.now() - 1000), attempts: 1 })
      .where('id', '=', m.id)
      .execute();
    const send = vi.fn();
    await sendDue(20, send);
    expect(send).not.toHaveBeenCalled();
    expect((await sms(a, p!))[0]).toMatchObject({ status: 'UNCERTAIN', error_category: 'INTERRUPTED' });
    await retryMessage(a, m.id);
    await expect(retryMessage(b, m.id)).rejects.toBeInstanceOf(UserError);
    await drain();
    expect((await sms(a, p!))[0]!.status).toBe('SUBMITTED');
  });
  it('wait longer after each failure, then stop', async () => {
    const id = await bk(a, await pat(a, '0771119999'), await ses(a));
    for (let i = 0; i < 5; i++) {
      await drain();
      await db()
        .updateTable('sms_jobs')
        .set({ next_attempt_at: new Date(Date.now() - 1000) })
        .where('status', '=', 'PENDING')
        .execute();
    }
    const m = (await sms(a, id))[0]!;
    expect((await getMessage(a, m.id))!.attempts).toBe(5);
    expect(m.status).toBe('FAILED');
    await expect(retryMessage(a, m.id)).rejects.toThrow('too many times');
    expect([1, 2, 3, 9].map(backoff)).toEqual([30, 60, 120, 480]);
  });
  it('made in practice are never sent for real after going live', async () => {
    const [p] = await people(a, await ses(a), 1);
    await mode('LIVE', { userId: '1', senderId: 'CLINIC', apiKey: 'k-123456' });
    const send = vi.fn();
    await sendDue(20, send);
    expect(send).not.toHaveBeenCalled();
    expect((await sms(a, p!))[0]).toMatchObject({ status: 'SKIPPED', error_category: 'MODE_CHANGED' });
  });
});

describe('the SMS account', () => {
  it('is sealed, needs all parts to go live, and never follows a changed address', async () => {
    await db().updateTable('sms_gateway').set({ api_key_sealed: null, mode: 'OFF' }).execute();
    await expect(mode('LIVE', { userId: '1', senderId: 'CLINIC' })).rejects.toThrow('API key');
    await mode('LIVE', { userId: '1', senderId: 'CLINIC', apiKey: 'k-secret-99' });
    const g = await readGateway();
    expect(g.ready).toBe(true);
    expect(JSON.stringify(g)).not.toContain('k-secret-99');
    await expect(mode('LIVE', { userId: '1', senderId: 'CLINIC', baseUrl: 'https://evil.example.com' })).rejects.toThrow('again');
    await db().updateTable('sms_gateway').set({ api_key_sealed: null, mode: 'OFF', user_id: '', sender_id: '' }).execute();
  });
});
