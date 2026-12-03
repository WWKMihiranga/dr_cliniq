import { z } from 'zod';
import { text } from './validation';

const opt = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => v?.trim() || null)
    .pipe(z.string().max(max, `Use ${max} characters or fewer`).nullable());
const reading = (min: number, max: number, whole = true) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    (whole ? z.coerce.number({ error: 'Enter a number' }).int('Use a whole number') : z.coerce.number({ error: 'Enter a number' }))
      .min(min, `Check this: lowest is ${min}`)
      .max(max, `Check this: highest is ${max}`)
      .optional(),
  );

export const medicine = z.object({
  name: opt(160),
  strength: opt(60),
  form: opt(60),
  dose: opt(80),
  route: opt(60),
  frequency: opt(80),
  duration: opt(60),
  quantity: opt(60),
  instructions: opt(300),
});
export type Medicine = z.infer<typeof medicine>;

/** A draft may be unfinished. What must be complete is checked when signing. */
export const draft = z.object({
  id: z.uuid(),
  version: z.number().int().min(1),
  complaint: opt(4000),
  history: opt(8000),
  examination: opt(8000),
  assessment: opt(4000),
  plan: opt(8000),
  followUp: opt(2000),
  advice: opt(2000),
  medicines: z.array(medicine).max(40, 'Use 40 medicines or fewer'),
  allergyChecked: z.boolean().optional(),
});
export type Draft = z.infer<typeof draft>;

export const prescriptionDraft = z.object({
  id: z.uuid(),
  version: z.number().int().min(1),
  advice: opt(2000),
  medicines: z.array(medicine).max(40, 'Use 40 medicines or fewer'),
  allergyChecked: z.boolean().optional(),
});

export const vitals = z
  .object({
    id: z.uuid(),
    systolic: reading(40, 300),
    diastolic: reading(20, 200),
    pulse: reading(20, 300),
    temperature: reading(30, 45, false),
    weight: reading(0.5, 400, false),
    height: reading(20, 260, false),
    oxygen: reading(50, 100),
    breathing: reading(4, 80),
  })
  .superRefine((v, ctx) => {
    const { id: _id, ...values } = v;
    if (Object.values(values).every((x) => x === undefined)) ctx.addIssue({ code: 'custom', path: ['systolic'], message: 'Enter at least one reading' });
    if ((v.systolic === undefined) !== (v.diastolic === undefined))
      ctx.addIssue({ code: 'custom', path: [v.systolic === undefined ? 'systolic' : 'diastolic'], message: 'Enter both numbers' });
    else if (v.systolic !== undefined && v.diastolic !== undefined && v.diastolic >= v.systolic)
      ctx.addIssue({ code: 'custom', path: ['diastolic'], message: 'This should be lower than the first' });
  });

export const addendum = z.object({ id: z.uuid(), body: text(3, 8000, 'Write the note'), reason: text(3, 500, 'Give a short reason') });
export const allergy = z.object({
  patientId: z.uuid(),
  substance: text(2, 120, 'What are they allergic to?'),
  reaction: opt(300),
  severity: z.preprocess((v) => v || undefined, z.enum(['MILD', 'MODERATE', 'SEVERE', 'UNKNOWN']).optional()),
  source: opt(120),
});
export const historyNote = z.object({
  patientId: z.uuid(),
  category: z.enum(['CONDITION', 'PROCEDURE', 'LONG_TERM_TREATMENT', 'BACKGROUND'], { error: 'Choose one' }),
  summary: text(3, 2000, 'Write the note'),
});

export const filled = (m: Medicine) => Object.values(m).some(Boolean);

/** The first thing missing before a prescription can be signed. */
export function medicineProblem(list: Medicine[]): string | null {
  for (const [i, m] of list.filter(filled).entries()) {
    const missing = !m.name ? 'a name' : !m.dose ? 'a dose' : !m.frequency ? 'how often' : null;
    if (missing) return `Medicine ${i + 1}${m.name ? ` (${m.name})` : ''} needs ${missing}.`;
  }
  return null;
}
