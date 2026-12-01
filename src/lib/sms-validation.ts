import { z } from 'zod';
import { text } from './validation';

const opt = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => v?.trim() || undefined)
    .pipe(z.string().max(max, `Use ${max} characters or fewer`).optional());
const on = z.literal('on').optional().transform(Boolean);

/** Only a public https address, so saved keys cannot be pointed at something on the server’s own network. */
const address = z
  .string()
  .trim()
  .transform((v, ctx) => {
    try {
      const url = new URL(v);
      const host = url.hostname;
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.port &&
        /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host) &&
        !/\.(local|internal|localhost)$/i.test(host)
      )
        return url.origin;
    } catch {}
    ctx.addIssue({ code: 'custom', message: 'Use a full web address that starts with https://' });
    return z.NEVER;
  });

export const gateway = z.object({
  mode: z.enum(['OFF', 'PRACTICE', 'LIVE']),
  provider: z.enum(['SMSLENZ', 'TEXTLK']),
  baseUrl: address,
  userId: opt(32),
  senderId: opt(11),
  apiKey: opt(300),
  timeout: z.coerce.number().int('Use a whole number').min(1, 'Use 1 or more').max(50, 'Use 50 or fewer'),
  unitCost: z.coerce.number({ error: 'Enter an amount' }).min(0, 'Use 0 or more').max(1000, 'Use 1000 or less'),
});

export const smsSettings = z.object({
  enabled: on,
  booking: on,
  cancellation: on,
  move: on,
  turn: on,
  delay: on,
  threshold: z.coerce.number({ error: 'Enter a number' }).int('Use a whole number').min(1, 'Use 1 or more').max(20, 'Use 20 or fewer'),
});

export const delay = z.object({ id: z.uuid(), reason: text(3, 120, 'Say why, in a few words'), hint: opt(60) });
