import 'server-only';
import type { ClinicUser } from '../auth/session';
import { ownDoctor } from '../clinic/access';
import { clinicDb } from '../db';
import { UserError } from '../errors';

/** Reception may run any queue. A doctor may run only their own sessions. */
export async function assertMayRun(user: ClinicUser, at: { sessionId?: string; entryId?: string; appointmentId?: string }) {
  if (user.role === 'MANAGER' || user.role === 'RECEPTIONIST') return;
  const doctor = await ownDoctor(user);
  if (doctor) {
    const c = clinicDb(user.schema);
    const s = at.sessionId
      ? await c.selectFrom('consultation_sessions').select('doctor_id').where('id', '=', at.sessionId).executeTakeFirst()
      : await c
          .selectFrom('queue_entries as q')
          .innerJoin('consultation_sessions as s', 's.id', 'q.session_id')
          .select('s.doctor_id')
          .where(at.entryId ? 'q.id' : 'q.appointment_id', '=', at.entryId ?? at.appointmentId ?? '')
          .executeTakeFirst();
    if (s?.doctor_id === doctor.id) return;
  }
  throw new UserError('This is not your session.');
}
