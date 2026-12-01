import { allow, clientIp } from '@/server/auth/rate-limit';
import { followLink } from '@/server/queue/links';
import { streamSession } from '@/server/queue/live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: RouteContext<'/api/live/track/[token]'>) {
  const ip = await clientIp();
  if (!(await allow('track-live', ip, ip === 'direct' ? 3000 : 120, 60))) return new Response(null, { status: 429 });
  const at = await followLink((await params).token);
  if (!at) return new Response(null, { status: 404 });
  return streamSession(at.sessionId, request.signal);
}
