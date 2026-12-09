import { z } from 'zod';

const MOBILE = /^(?:\+94|94|0)?7[0124-8]\d{7}$/;

/** Any way a Sri Lankan number is written, with or without the country code or the 0, to +94 and nine digits. */
export const toE164 = (v: string) => `+94${v.length === 9 ? v : v.replace(/^(?:\+94|94|0)/, '')}`;

export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

export const password = z
  .string()
  .max(128, 'Use 128 characters or fewer')
  .refine((v) => v.length >= 10 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v), {
    message: 'Use at least 10 characters with a capital letter, a small letter, a number and a symbol',
  });

export const mobile = z
  .string()
  .transform((v) => v.trim().replace(/[\s\-()]/g, ''))
  .refine((v) => MOBILE.test(v), { message: 'Enter a Sri Lankan mobile number, such as 77 123 4567' })
  .transform(toE164);

export const text = (min: number, max: number, message: string) =>
  z
    .string()
    .transform((v) => v.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min, message).max(max, `Use ${max} characters or fewer`));

export const registration = z.object({
  clinicName: text(2, 120, 'Enter the clinic name'),
  ownerName: text(2, 120, 'Enter your full name'),
  email,
  mobile,
  address: text(5, 300, 'Enter the clinic address'),
  password,
  acceptTerms: z.literal('on', { error: 'Please agree before sending' }),
});

export const signIn = z.object({ email, password: z.string().min(1, 'Enter your password').max(128) });
export const staffInvite = z.object({ email, role: z.enum(['CASHIER', 'RECEPTIONIST']) });
export const acceptInvite = z.object({ token: z.string().min(20).max(100), name: text(2, 120, 'Enter your full name'), password });
export const resetPassword = z.object({ token: z.string().min(20).max(100), password });
export const newPassword = z.object({ current: z.string().min(1, 'Enter your password now').max(128), password });
export const catalogItem = z.object({
  kind: z.enum(['specialization', 'qualification', 'relationship']),
  name: text(2, 80, 'Enter a name'),
});
export const rejection = z.object({ id: z.uuid(), reason: text(3, 300, 'Give a short reason') });
export const uuid = z.uuid();

export type FieldErrors = Record<string, string>;

/** First message per field, ready for a form. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    out[key] ??= issue.message;
  }
  return out;
}
