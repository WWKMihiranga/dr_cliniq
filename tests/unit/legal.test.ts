import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { legal, legalReady } from '@/config/legal';
import { isDate } from '@/lib/time';

const text = (f: string) => readFileSync(f, 'utf8').replace(/\s+/g, ' ');
it('the legal pages keep to the facts of the program', () => {
  expect(isDate(legal.version)).toBe(true);
  if (!legal.reviewed) expect(legalReady()).toBe(false);
  const privacy = text('src/app/privacy/page.tsx');
  // If one of these changes in the program, the notice has to change with it.
  expect(text('src/server/auth/session.ts')).toContain('const HOURS = 12;');
  expect(privacy).toContain('12 hours');
  expect(text('src/server/worker/closer.ts')).toContain("now() - interval '30 days'");
  expect(text('src/server/worker/closer.ts')).toContain("now() - interval '2 days'");
  expect(text('src/server/backup/run.ts')).toContain('|| 30)');
  expect(privacy).toContain('about 30 days');
  expect(privacy).toContain('within one month');
  expect(privacy).toContain('under 16');
});

it('finds medicines that may clash with an allergy, by name or family, and nothing else', async () => {
  const { allergyClashes } = await import('@/lib/allergy-check');
  const names = (allergies: string[], meds: string[]) => allergyClashes(allergies, meds).map((c) => c.medicine);
  expect(names(['Penicillin'], ['Amoxicillin 500 mg', 'Co-amoxiclav', 'Paracetamol', 'Flucloxacillin'])).toEqual([
    'Amoxicillin 500 mg',
    'Co-amoxiclav',
    'Flucloxacillin',
  ]);
  expect(names(['Sulfa drugs'], ['Co-trimoxazole', 'Metformin'])).toEqual(['Co-trimoxazole']);
  expect(names(['Ibuprofen'], ['Diclofenac sodium', 'Omeprazole'])).toEqual(['Diclofenac sodium']);
  expect(names(['Seafood'], ['Amoxicillin'])).toEqual([]);
  expect(names(['Metformin'], ['METFORMIN 500mg'])).toEqual(['METFORMIN 500mg']);
  expect(names([], ['Amoxicillin'])).toEqual([]);
  expect(names(['Penicillin'], ['', '  '])).toEqual([]);
});

it('knows brand names, and warns more softly about related families', async () => {
  const { allergyClashes, clashText } = await import('@/lib/allergy-check');
  expect(allergyClashes(['Penicillin'], ['Amoxil 250 mg', 'Floxapen'])).toEqual([
    { medicine: 'Amoxil 250 mg', allergy: 'Penicillin' },
    { medicine: 'Floxapen', allergy: 'Penicillin' },
  ]);
  expect(allergyClashes(['Ibuprofen'], ['Voltaren gel'])).toEqual([{ medicine: 'Voltaren gel', allergy: 'Ibuprofen' }]);
  const related = allergyClashes(['Penicillin'], ['Cefalexin 500 mg', 'Meropenem', 'Paracetamol']);
  expect(related).toEqual([
    { medicine: 'Cefalexin 500 mg', allergy: 'Penicillin', related: true },
    { medicine: 'Meropenem', allergy: 'Penicillin', related: true },
  ]);
  expect(allergyClashes(['Cephalexin'], ['Amoxicillin'])[0]?.related).toBe(true);
  expect(allergyClashes(['Sulfa drugs'], ['Celecoxib'])[0]?.related).toBe(true);
  // A real match outranks a related family.
  expect(allergyClashes(['Penicillin', 'Cefalexin'], ['Cefalexin'])).toEqual([{ medicine: 'Cefalexin', allergy: 'Cefalexin' }]);
  expect(clashText(related)).toBe(
    'Possible cross-reaction, check before prescribing: Cefalexin 500 mg (related to Penicillin allergy), Meropenem (related to Penicillin allergy).',
  );
  expect(clashText([{ medicine: 'Amoxil', allergy: 'Penicillin' }])).toBe('Possible allergy: Amoxil (allergic to Penicillin).');
});
