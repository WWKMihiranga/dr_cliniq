import { uuid } from '@/lib/validation';
import { pendingClinicUser, touchSession } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { getSession } from '@/server/clinic/sessions';
import { streamSession } from '@/server/queue/live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: RouteContext<'/api/live/session/[id]'>) {
  const user = await pendingClinicUser();
  if (user?.mfaState !== 'DONE' || user.role === 'CASHIER') return new Response(null, { status: 403 });
  const id = uuid.safeParse((await params).id);
  const session = id.success ? await getSession(user, id.data) : undefined;
  if (!id.success || !session) return new Response(null, { status: 404 });
  if (user.role === 'DOCTOR' && (await ownDoctor(user))?.id !== session.doctor_id) return new Response(null, { status: 403 });
  // A queue screen left open is in use, so it keeps the sign-in from ending for being idle.
  const keep = setInterval(() => touchSession(user.sessionId).catch(() => undefined), 60_000);
  request.signal.addEventListener('abort', () => clearInterval(keep), { once: true });
  return streamSession(id.data, request.signal);
}
