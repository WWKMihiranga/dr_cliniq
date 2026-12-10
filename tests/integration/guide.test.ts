import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/server/db';
import { guideFor, markDone, markWelcomed, readGuide } from '@/server/guide';

const run = randomUUID().slice(0, 8);
const ids: string[] = [];
const person = async (name: string) => {
  const u = await db()
    .insertInto('users')
    .values({ name, email: `guide_${name}_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  ids.push(u.id);
  return u.id;
};
let one: string;
let two: string;

beforeAll(async () => {
  one = await person('one');
  two = await person('two');
});
afterAll(async () => {
  await db().deleteFrom('users').where('id', 'in', ids).execute();
});

describe('Pip’s guide remembers', () => {
  it('nothing for someone new: the welcome is still to come', async () => {
    expect(await readGuide(one, 'RECEPTIONIST')).toEqual({ welcomed: false, done: [] });
  });

  it('the welcome once, whatever the answer, and asking again changes nothing', async () => {
    await markWelcomed(one, 'RECEPTIONIST');
    const first = await db().selectFrom('guide_progress').select('welcomed_at').where('user_id', '=', one).executeTakeFirstOrThrow();
    await markWelcomed(one, 'RECEPTIONIST');
    const again = await db().selectFrom('guide_progress').select('welcomed_at').where('user_id', '=', one).executeTakeFirstOrThrow();
    expect(again.welcomed_at).toEqual(first.welcomed_at);
    expect((await readGuide(one, 'RECEPTIONIST')).welcomed).toBe(true);
  });

  it('each finished section once, in the order finished', async () => {
    await markDone(one, 'RECEPTIONIST', 'bookings');
    await markDone(one, 'RECEPTIONIST', 'around');
    await markDone(one, 'RECEPTIONIST', 'bookings');
    expect((await readGuide(one, 'RECEPTIONIST')).done).toEqual(['bookings', 'around']);
  });

  it('per person and per job: someone else, or the same person in another job, starts fresh', async () => {
    expect(await readGuide(two, 'RECEPTIONIST')).toEqual({ welcomed: false, done: [] });
    expect(await readGuide(one, 'MANAGER')).toEqual({ welcomed: false, done: [] });
  });

  it('finishing a section counts as having seen the welcome', async () => {
    await markDone(two, 'CASHIER', 'till');
    expect(await readGuide(two, 'CASHIER')).toEqual({ welcomed: true, done: ['till'] });
  });

  it('gives the portal that job’s own sections', async () => {
    const g = await guideFor(two, 'CASHIER');
    expect(g.list.map((s) => s.id)).toContain('till');
    expect(g.list.map((s) => s.id)).not.toContain('queue');
    expect(g.list.every((s) => s.minutes >= 1)).toBe(true);
  });

  it('forgets everything when the person is removed', async () => {
    await db().deleteFrom('users').where('id', '=', two).execute();
    expect(await db().selectFrom('guide_progress').select('scope').where('user_id', '=', two).execute()).toEqual([]);
  });
});
