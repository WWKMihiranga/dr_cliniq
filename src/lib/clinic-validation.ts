import { z } from 'zod';
import { isDate, OVERNIGHT_MAX_MINUTES, sessionMinutes, today } from './time';
import { email, mobile, text, toE164 } from './validation';

const optional = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => v?.trim().replace(/[^\S\n]+/g, ' ') || null)
    .pipe(z.string().max(max, `Use ${max} characters or fewer`).nullable());
const optionalOf = <T extends z.ZodType>(rule: T) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), rule.optional());
const day = z.string().refine(isDate, { message: 'Choose a date' });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time');
const whole = (min: number, max: number, label: string) =>
  z.coerce
    .number({ error: `Enter ${label}` })
    .int('Use a whole number')
    .min(min, `Use ${min} or more`)
    .max(max, `Use ${max} or fewer`);

export const capacity = whole(1, 500, 'how many patients');
export const minutesEach = whole(1, 240, 'the minutes');
const version = z.coerce.number().int().min(1);

export const doctor = z.object({
  fullName: text(2, 120, 'Enter the doctor’s full name'),
  displayName: optional(120),
  councilNumber: z
    .string()
    .optional()
    .transform((v) => v?.trim().toUpperCase().replace(/\s+/g, ' ') || null)
    .refine((v) => v === null || /^[A-Z0-9][A-Z0-9 /.-]{1,19}$/.test(v), { message: 'Enter the number as it is on the certificate' }),
  specializationId: z.uuid('Choose one'),
  qualificationId: z.uuid('Choose one'),
  contactNumber: mobile,
  email: optionalOf(email),
  confirmDuplicate: z.literal('on').optional(),
});
export const doctorEdit = doctor.extend({ id: z.uuid(), version, contactNumber: optionalOf(mobile) });
export const doctorInvite = z.object({ id: z.uuid(), email });

/** Every booked patient must fit inside the session. */
export function fitProblem(minutes: number, patients: number, each: number): { field: string; message: string } | null {
  if (minutes <= 0)
    return { field: 'endTime', message: `The end must be after the start. A session past midnight can be up to ${OVERNIGHT_MAX_MINUTES / 60} hours.` };
  if (each > minutes) return { field: 'minutesEach', message: `The session is only ${minutes} minutes long` };
  if (patients * each > minutes) {
    return {
      field: 'capacity',
      message: `${patients} patients at ${each} minutes need ${patients * each} minutes, but there are ${minutes}. Use ${Math.floor(minutes / each)} or fewer.`,
    };
  }
  return null;
}
const mustFit = (v: { startTime: string; endTime: string; capacity: number; minutesEach: number }, ctx: z.RefinementCtx) => {
  const p = fitProblem(sessionMinutes(v.startTime, v.endTime), v.capacity, v.minutesEach);
  if (p) ctx.addIssue({ code: 'custom', path: [p.field], message: p.message });
};

export const schedule = z
  .object({
    doctorId: z.uuid(),
    days: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Choose at least one day'),
    startTime: time,
    endTime: time,
    capacity,
    minutesEach,
    from: day,
    until: optionalOf(day),
    horizon: whole(1, 365, 'the number of days'),
  })
  .superRefine(mustFit)
  .refine((v) => !v.until || v.until >= v.from, { path: ['until'], message: 'This must be after the first day' });
export const scheduleResize = z.object({ id: z.uuid(), capacity, minutesEach });
export const scheduleExtend = z.object({ id: z.uuid(), horizon: whole(1, 180, 'the number of days') });
export const withReason = z.object({ id: z.uuid(), reason: text(3, 500, 'Give a short reason') });

const sessionFields = {
  date: day,
  startTime: time,
  endTime: time,
  capacity,
  minutesEach,
  location: optional(120),
  notes: optional(1000),
};
export const session = z.object({ doctorId: z.uuid('Choose a doctor'), ...sessionFields }).superRefine(mustFit);
export const sessionEdit = z.object({ id: z.uuid(), version, told: z.literal('on').optional(), ...sessionFields }).superRefine(mustFit);

const phone = (message: string) =>
  z
    .string()
    .transform((v) => v.trim().replace(/[\s\-()]/g, ''))
    .refine((v) => /^(?:\+94|94|0)?[1-9]\d{8}$/.test(v), { message })
    .transform(toE164);

export const patient = z
  .object({
    fullName: text(2, 200, 'Enter the patient’s name'),
    preferredName: optional(150),
    dateOfBirth: optionalOf(day),
    age: optionalOf(whole(0, 130, 'the age')),
    sex: optionalOf(z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN'])),
    address: optional(2000),
    phone: optionalOf(phone('Enter a Sri Lankan number, such as 77 123 4567')),
    phone2: optionalOf(phone('Enter a Sri Lankan number, such as 77 123 4567')),
    guardianName: optional(120),
    guardianRelationship: optional(80),
    guardianPhone: optionalOf(mobile),
    noPhoneReason: optional(500),
    confirmDifferent: z.literal('on').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.dateOfBirth && (v.dateOfBirth > today() || v.dateOfBirth < '1900-01-01'))
      ctx.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Check the year' });
    if (!v.phone && !v.phone2 && !v.guardianPhone && (v.noPhoneReason?.length ?? 0) < 3)
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Enter a phone number, or say below why there is none' });
    if ((v.guardianName || v.guardianRelationship) && !v.guardianPhone)
      ctx.addIssue({ code: 'custom', path: ['guardianPhone'], message: 'Enter the guardian’s mobile' });
  });
export const patientVersion = z.object({ id: z.uuid(), version });

export const booking = z.object({
  patientId: z.uuid(),
  sessionId: z.uuid(),
  source: z.enum(['PHONE', 'WALK_IN'], { error: 'Choose one' }),
  notes: optional(1000),
  key: z.uuid(),
});
export const move = z.object({ id: z.uuid(), sessionId: z.uuid('Choose a session'), reason: optional(500), key: z.uuid() });
