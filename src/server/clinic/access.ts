import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { type ClinicUser, requireClinic } from '../auth/session';
import { clinicDb } from '../db';

/** The signed-in doctor's own profile, or null when unlinked, inactive or suspended. */
export const ownDoctor = cache(async (user: ClinicUser) => {
  if (user.role !== 'DOCTOR') return null;
  const row = await clinicDb(user.schema)
    .selectFrom('doctor_user_links as l')
    .innerJoin('doctors as d', 'd.id', 'l.doctor_id')
    .select(['d.id', 'd.display_name', 'd.credential_review_status'])
    .where('l.user_id', '=', user.userId)
    .where('l.active', '=', true)
    .where('d.status', '=', 'ACTIVE')
    .where('d.credential_review_status', '<>', 'SUSPENDED')
    .executeTakeFirst();
  return row ?? null;
});

export async function requireDoctor() {
  const user = await requireClinic('DOCTOR');
  const doctor = await ownDoctor(user);
  if (!doctor) redirect('/clinic');
  return { user, doctor };
}
