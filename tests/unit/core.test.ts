import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, overnight, sessionMinutes, sessionToday, showRange, today } from '@/lib/time';
import { email, mobile, password } from '@/lib/validation';
import { base32, fromBase32, matchTotp, open, seal, totp } from '@/server/auth/crypto';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import { assertClinicSchema, newClinicSchemaName, quoteClinicSchema } from '@/server/db/identifiers';

beforeAll(() => {
  process.env.SECRET_KEY = 'ab'.repeat(32);
});

describe('two-step codes', () => {
  // RFC 6238 test secret "12345678901234567890"
  const secret = base32(Buffer.from('12345678901234567890'));
  it('matches the published RFC 6238 values', () => {
    expect(totp(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totp(secret, Math.floor(1111111109 / 30))).toBe('081804');
  });
  it('allows one step of drift and no more', () => {
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(matchTotp(secret, totp(secret, step - 1), now)).toBe(step - 1);
    expect(matchTotp(secret, totp(secret, step - 2), now)).toBeNull();
    expect(matchTotp(secret, '12a456', now)).toBeNull();
  });
  it('round-trips base32', () => expect(fromBase32(base32(Buffer.from('hello there'))).toString()).toBe('hello there'));
});

describe('sealed secrets', () => {
  it('round-trips and rejects tampering', () => {
    const sealed = seal('secret');
    expect(open(sealed)).toBe('secret');
    const [n, b, t] = sealed.split('.');
    const other = `${b![0] === 'A' ? 'B' : 'A'}${b!.slice(1)}`;
    expect(() => open([n, other, t].join('.'))).toThrow();
  });
});

describe('passwords', () => {
  it('verifies, and never accepts a missing account', async () => {
    const hash = await hashPassword('Right-Pass-1!');
    expect(await verifyPassword(hash, 'Right-Pass-1!')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
    expect(await verifyPassword(null, 'not-a-real-password')).toBe(false);
  });
  it('asks for strength', () => {
    expect(password.safeParse('Good-Pass-123').success).toBe(true);
    for (const weak of ['Short-1a', 'alllowercase-1', 'NoSymbol1234', 'NoNumber-abc']) expect(password.safeParse(weak).success).toBe(false);
  });
});

describe('contact details', () => {
  it('stores Sri Lankan mobiles one way', () => {
    for (const v of ['077 123 4567', '+94771234567', '94 77-123-4567', '77 123 4567', '771234567']) expect(mobile.parse(v)).toBe('+94771234567');
    for (const v of ['0731234567', '0112345678', '123']) expect(mobile.safeParse(v).success).toBe(false);
  });
  it('lowercases email', () => expect(email.parse('  Me@Example.COM ')).toBe('me@example.com'));
});

describe('clinic schema names', () => {
  it('are safe for any clinic name', () => {
    for (const n of ['Lake View Clinic', 'නිරෝගී', '"; DROP SCHEMA platform; --', 'x'.repeat(200)]) {
      const name = newClinicSchemaName(n, '123456');
      expect(name.length).toBeLessThanOrEqual(63);
      expect(assertClinicSchema(name)).toBe(name);
    }
  });
  it('reject anything else', () => {
    for (const n of ['platform', 'public', 'clinic_a_1; drop', 'clinic_A_123456']) expect(() => quoteClinicSchema(n)).toThrow();
  });
});

describe('sessions past midnight', () => {
  it('reads an end before the start as the next day, up to 12 hours', () => {
    expect(sessionMinutes('09:00', '13:00')).toBe(240);
    expect(sessionMinutes('20:00', '01:00')).toBe(300);
    expect(overnight('20:00', '01:00')).toBe(true);
    expect(sessionMinutes('20:00', '09:00')).toBe(0);
    expect(sessionMinutes('10:00', '10:00')).toBe(0);
  });
  it('says next day, and still counts as today while it runs', () => {
    expect(showRange(new Date('2026-12-09T14:30:00Z'), new Date('2026-12-09T19:30:00Z'))).toBe('8:00 pm to 1:00 am next day');
    expect(showRange(new Date('2026-12-09T03:30:00Z'), new Date('2026-12-09T18:30:00Z'))).toBe('9:00 am to 12:00 am');
    const soon = new Date(Date.now() + 3_600_000);
    expect(sessionToday({ local_date: addDays(today(), -1), end_at: soon })).toBe(true);
    expect(sessionToday({ local_date: addDays(today(), -1), end_at: new Date(Date.now() - 1000) })).toBe(false);
    expect(sessionToday({ local_date: addDays(today(), 1), end_at: soon })).toBe(false);
  });
});
