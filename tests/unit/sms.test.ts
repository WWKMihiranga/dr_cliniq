import { describe, expect, it, vi } from 'vitest';
import { canGo, waitRange } from '@/lib/queue';
import { gateway } from '@/lib/sms-validation';
import { checkAccount, liveSend, practiceSend } from '@/server/sms/providers';
import { fill, shortReason } from '@/server/sms/text';

const account = { vendor: 'SMSLENZ' as const, baseUrl: 'https://sms.example.com', userId: '7', apiKey: 'top-secret', timeoutMs: 50 };
const msg = { to: '+94771234567', sender: 'Clinic', message: 'hi' };
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('message text', () => {
  it('never expands text typed by staff, and stays in plain characters', () => {
    expect(fill('{{a}} {{b}}', { a: '{{b}}', b: 'x' })).toBe('{{b}} x');
    expect(fill('Dr Perera’s “clinic” – closed', {})).toBe('Dr Perera\'s "clinic" - closed');
    expect(shortReason('  Held  up!!! ')).toBe('Held up');
    expect(shortReason('x'.repeat(500)).length).toBeLessThanOrEqual(120);
  });
});

describe('live sending', () => {
  it('reads SMSLenz answers', async () => {
    const f = reply({ success: true, data: { campaign_id: 55 } });
    expect(await liveSend(account, msg, f)).toEqual({ result: 'ACCEPTED', id: '55', cost: null });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe('https://sms.example.com/api/send-sms');
    expect(JSON.parse(init.body as string)).toMatchObject({ user_id: '7', sender_id: 'Clinic', contact: '+94771234567' });
  });
  it('tries again only when that is safe', async () => {
    expect((await liveSend(account, msg, reply({}, 503))).result).toBe('TEMPORARY');
    expect((await liveSend(account, msg, reply({}, 429))).result).toBe('TEMPORARY');
    expect((await liveSend(account, msg, reply({}, 401))).result).toBe('PERMANENT');
    expect((await liveSend(account, msg, reply({ success: false }))).result).toBe('PERMANENT');
    const slow = ((_: string, i: RequestInit) =>
      new Promise((_r, no) => i.signal?.addEventListener('abort', () => no(i.signal?.reason)))) as unknown as typeof fetch;
    expect((await liveSend(account, msg, slow)).result).toBe('UNCERTAIN');
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect((await liveSend(account, msg, down)).result).toBe('TEMPORARY');
  });
  it('never shows the key in an error', async () => {
    const r = await liveSend(account, msg, reply({ message: 'bad key top-secret' }, 400));
    expect(JSON.stringify(r)).not.toContain('top-secret');
    expect((await checkAccount(account, reply({ success: false, message: 'top-secret no' }))).message).not.toContain('top-secret');
  });
  it('speaks Text.lk too', async () => {
    const f = reply({ status: 'success', data: { uid: 'u1', cost: '0.75' } });
    expect(await liveSend({ ...account, vendor: 'TEXTLK' }, msg, f)).toEqual({ result: 'ACCEPTED', id: 'u1', cost: 0.75 });
    const [, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(JSON.parse(init.body as string).recipient).toBe('94771234567');
  });
  it('practice sends nothing', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    expect((await practiceSend(msg)).result).toBe('ACCEPTED');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('gateway address', () => {
  const base = { mode: 'OFF', provider: 'SMSLENZ', timeout: '30', unitCost: '0.6' };
  it('must be a public https address', () => {
    expect(gateway.parse({ ...base, baseUrl: 'https://smslenz.lk/anything' }).baseUrl).toBe('https://smslenz.lk');
    for (const bad of [
      'http://smslenz.lk',
      'https://localhost',
      'https://127.0.0.1',
      'https://10.0.0.1',
      'https://[::1]',
      'https://db.internal',
      'https://x.lk:8443',
      'https://a:b@x.lk',
      'file:///etc/passwd',
      'x',
    ]) {
      expect(gateway.safeParse({ ...base, baseUrl: bad }).success, bad).toBe(false);
    }
  });
});

describe('queue rules', () => {
  it('allows only sensible steps', () => {
    expect(canGo('RESERVED', 'WAITING')).toBe(true);
    expect(canGo('RESERVED', 'CALLED')).toBe(false);
    expect(canGo('COMPLETED', 'WAITING')).toBe(false);
    expect(canGo('NO_SHOW', 'WAITING')).toBe(false);
  });
  it('gives a range, or nothing when a guess would mislead', () => {
    expect(waitRange({ status: 'OPEN', ahead: 2, minutesEach: 10, busy: true })).toEqual([24, 38]);
    expect(waitRange({ status: 'OPEN', ahead: 0, minutesEach: 10, busy: false })).toEqual([0, 5]);
    expect(waitRange({ status: 'PAUSED', ahead: 2, minutesEach: 10, busy: true })).toBeNull();
  });
});
