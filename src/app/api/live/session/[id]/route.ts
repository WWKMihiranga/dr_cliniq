import { uuid } from '@/lib/validation';
import { pendingClinicUser } from '@/server/auth/session';
import { getSession } from '@/server/clinic/sessions';
import { streamSession } from '@/server/queue/live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: RouteContext<'/api/live/session/[id]'>) {
  const user = await pendingClinicUser();
  if (user?.mfaState !== 'DONE' || user.role === 'CASHIER') return new Response(null, { status: 403 });
  const id = uuid.safeParse((await params).id);
  if (!id.success || !(await getSession(user, id.data))) return new Response(null, { status: 404 });
  return streamSession(id.data, request.signal);
}
