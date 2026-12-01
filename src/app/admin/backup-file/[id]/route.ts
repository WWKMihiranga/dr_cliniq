import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { uuid } from '@/lib/validation';
import { checkPass } from '@/server/auth/pass';
import { requireAdmin } from '@/server/auth/session';
import { noteDownload, readyBackup } from '@/server/backup/backups';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: RouteContext<'/admin/backup-file/[id]'>) {
  const admin = await requireAdmin();
  const id = uuid.safeParse((await params).id);
  if (!id.success || !checkPass(request.nextUrl.searchParams.get('pass'), admin.userId, id.data))
    return new Response('This link has ended. Ask for the download again.', { status: 403 });
  const b = await readyBackup(id.data);
  const size = b
    ? await stat(/* turbopackIgnore: true */ b.path).then(
        (s) => s.size,
        () => null,
      )
    : null;
  if (!b || size === null) return new Response('This backup file is missing.', { status: 404 });
  await noteDownload(admin.userId, b.id);
  return new Response(Readable.toWeb(createReadStream(/* turbopackIgnore: true */ b.path)) as ReadableStream, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(size),
      'Content-Disposition': `attachment; filename="${b.file_name}"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  });
}
