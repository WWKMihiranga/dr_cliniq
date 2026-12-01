import type { NextRequest } from 'next/server';
import { today } from '@/lib/time';
import { checkPass } from '@/server/auth/pass';
import { allow } from '@/server/auth/rate-limit';
import { requireClinic } from '@/server/auth/session';
import { exportClinic, noteExport } from '@/server/backup/export';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await requireClinic('MANAGER');
  if (!checkPass(request.nextUrl.searchParams.get('pass'), user.userId, user.tenantId))
    return new Response('This link has ended. Ask for the download again.', { status: 403 });
  if (!(await allow('export', user.tenantId, 10, 3600))) return new Response('Too many downloads. Please try again in an hour.', { status: 429 });
  await noteExport(user);
  const name =
    user.clinicName
      .normalize('NFKD')
      .replace(/[^\w]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'clinic';
  return new Response(exportClinic(user), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${name}-data-${today()}.zip"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  });
}
