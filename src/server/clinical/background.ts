import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { allergy, historyNote } from '@/lib/clinical-validation';
import type { ClinicUser } from '../auth/session';
import { clinicDb } from '../db';
import { UserError } from '../errors';
import { assertTreats, noteAccess } from './shared';

/** Seen by everyone who cares for the patient, but not by the cashier. */
export async function allergies(user: ClinicUser, patientId: string) {
  if (user.role === 'CASHIER') return null;
  const c = clinicDb(user.schema);
  if (user.role === 'DOCTOR') await assertTreats(c, user, patientId);
  const status = await c.selectFrom('patient_allergy_status').select('status').where('patient_id', '=', patientId).executeTakeFirst();
  const items = await c
    .selectFrom('patient_allergies')
    .select(['id', 'substance', 'reaction', 'severity', 'information_source'])
    .where('patient_id', '=', patientId)
    .where('status', '=', 'ACTIVE')
    .orderBy('created_at')
    .execute();
  // The list itself decides. A stored "none" never hides a recorded allergy.
  return {
    status: items.length ? ('ALLERGIES_RECORDED' as const) : status?.status === 'NO_KNOWN_ALLERGIES' ? ('NO_KNOWN_ALLERGIES' as const) : ('UNKNOWN' as const),
    items,
  };
}
export type Allergies = NonNullable<Awaited<ReturnType<typeof allergies>>>;

const lock = (tx: ReturnType<typeof clinicDb>, id: string) => tx.selectFrom('patients').select('id').where('id', '=', id).forUpdate().executeTakeFirst();

async function setStatus(
  tx: ReturnType<typeof clinicDb>,
  user: ClinicUser,
  patientId: string,
  status: 'UNKNOWN' | 'ALLERGIES_RECORDED' | 'NO_KNOWN_ALLERGIES',
) {
  const v = { status, confirmed_by: user.userId, confirmed_at: new Date(), updated_at: new Date() };
  await tx
    .insertInto('patient_allergy_status')
    .values({ patient_id: patientId, ...v })
    .onConflict((oc) => oc.column('patient_id').doUpdateSet(v))
    .execute();
}

export async function addAllergy(user: ClinicUser, input: z.infer<typeof allergy>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await assertTreats(tx, user, input.patientId);
      await lock(tx, input.patientId);
      const have = await tx
        .selectFrom('patient_allergies')
        .select('substance')
        .where('patient_id', '=', input.patientId)
        .where('status', '=', 'ACTIVE')
        .execute();
      if (have.some((h) => h.substance.toLowerCase() === input.substance.toLowerCase())) throw new UserError('This is already in the list', 'substance');
      await tx
        .insertInto('patient_allergies')
        .values({
          id: randomUUID(),
          patient_id: input.patientId,
          substance: input.substance,
          reaction: input.reaction,
          severity: input.severity ?? null,
          information_source: input.source,
          recorded_by: user.userId,
        })
        .execute();
      await setStatus(tx, user, input.patientId, 'ALLERGIES_RECORDED');
      await noteAccess(tx, user, 'allergy.added', 'patient', input.patientId, { substance: input.substance });
    });
}

export async function removeAllergy(user: ClinicUser, id: string, reason: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const found = await tx
        .selectFrom('patient_allergies')
        .select(['patient_id', 'substance'])
        .where('id', '=', id)
        .where('status', '=', 'ACTIVE')
        .executeTakeFirst();
      if (!found) throw new UserError('This is no longer in the list.');
      await assertTreats(tx, user, found.patient_id);
      await lock(tx, found.patient_id);
      await tx.updateTable('patient_allergies').set({ status: 'INACTIVE', updated_at: new Date() }).where('id', '=', id).execute();
      const left = await tx
        .selectFrom('patient_allergies')
        .select('id')
        .where('patient_id', '=', found.patient_id)
        .where('status', '=', 'ACTIVE')
        .executeTakeFirst();
      // With none left nobody has confirmed there are none, so it must be asked again.
      if (!left) await setStatus(tx, user, found.patient_id, 'UNKNOWN');
      await noteAccess(tx, user, 'allergy.removed', 'patient', found.patient_id, { substance: found.substance, reason });
    });
}

export async function confirmNoAllergies(user: ClinicUser, patientId: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await assertTreats(tx, user, patientId);
      await lock(tx, patientId);
      if (await tx.selectFrom('patient_allergies').select('id').where('patient_id', '=', patientId).where('status', '=', 'ACTIVE').executeTakeFirst())
        throw new UserError('An allergy is recorded. Remove it first if it is wrong.');
      await setStatus(tx, user, patientId, 'NO_KNOWN_ALLERGIES');
      await noteAccess(tx, user, 'allergy.none_confirmed', 'patient', patientId);
    });
}

export async function longTermNotes(user: ClinicUser, patientId: string) {
  if (user.role !== 'DOCTOR' && user.role !== 'MANAGER') return [];
  const c = clinicDb(user.schema);
  await assertTreats(c, user, patientId);
  return c
    .selectFrom('patient_medical_history')
    .select(['id', 'category', 'summary', 'created_at'])
    .where('patient_id', '=', patientId)
    .orderBy('created_at', 'desc')
    .limit(100)
    .execute();
}

export async function addLongTermNote(user: ClinicUser, input: z.infer<typeof historyNote>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await assertTreats(tx, user, input.patientId);
      await tx
        .insertInto('patient_medical_history')
        .values({ id: randomUUID(), patient_id: input.patientId, category: input.category, summary: input.summary, recorded_by: user.userId })
        .execute();
      await noteAccess(tx, user, 'history.added', 'patient', input.patientId);
    });
}
