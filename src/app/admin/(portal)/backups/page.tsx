import type { Metadata } from 'next';
import { deleteBackup, downloadBackup } from '@/app/admin/backup-actions';
import { BackupNow } from '@/components/admin/backup-now';
import { Confirm } from '@/components/ui/confirm';
import { DownloadForm } from '@/components/ui/download-form';
import { Empty, one, PageHead, Pager, pageOf } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { showStamp } from '@/lib/time';
import { requireAdmin } from '@/server/auth/session';
import { listBackups } from '@/server/backup/backups';
import { senderSeen } from '@/server/sms/gateway';

export const metadata: Metadata = { title: 'Backups' };
const size = (b: string | null) => {
  const n = Number(b ?? 0);
  return n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
};

const SIZE = 25;

export default async function Page({ searchParams }: PageProps<'/admin/backups'>) {
  await requireAdmin();
  const asked = one((await searchParams).page);
  const [rows, running] = await Promise.all([listBackups(), senderSeen()]);
  const busy = rows.some((r) => r.kind === 'MANUAL' && (r.status === 'RUNNING' || (r.status === 'WAITING' && r.attempts === 0)));
  const good = rows.find((r) => r.status === 'READY' && r.there);
  const late = !good?.finished_at || Date.now() - good.finished_at.getTime() > 26 * 3_600_000;
  const shown = pageOf(rows, asked, SIZE);
  return (
    <>
      <PageHead title="Backups" sub="Every clinic and every account, in one locked file" />
      {running ? null : <p className="mb-6 border-s-4 border-error ps-3">The worker is not running, so no backups can be made.</p>}
      {rows.length && late ? <p className="mb-6 border-s-4 border-error ps-3">There is no good backup from the last day. Make one now.</p> : null}
      <BackupNow busy={busy && running} />
      <p className="mt-4 mb-section text-mute">
        One is also made every night. Each backup is read back before it is called good. Download a copy now and then, and keep it away from this server.
      </p>
      {rows.length ? (
        <ul className="panel rows" data-tour="backups-list">
          {shown.items.map((r) => {
            const lost = r.status === 'READY' && !r.there;
            const [tone, text] = lost
              ? (['bad', 'File missing'] as const)
              : (
                  {
                    READY: ['good', 'Good'],
                    FAILED: ['bad', 'Failed'],
                    RUNNING: ['wait', 'Being made'],
                    WAITING: ['wait', 'Waiting'],
                    REMOVED: ['off', 'Deleted'],
                  } as const
                )[r.status];
            return (
              <li key={r.id} className="grid gap-x-4 gap-y-3 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="font-semibold">{showStamp(r.finished_at ?? r.created_at)}</p>
                  <p className="text-sm break-words text-mute">
                    {[
                      r.kind === 'DAILY' ? 'Nightly' : `Made by ${r.by ?? 'an admin'}`,
                      r.note,
                      r.status === 'READY'
                        ? `${size(r.size_bytes)}, ${r.clinics} clinic${r.clinics === 1 ? '' : 's'}, ${Number(r.rows_count).toLocaleString('en')} records`
                        : null,
                      r.downloaded_at ? `downloaded ${showStamp(r.downloaded_at)}` : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  {r.problem && r.status !== 'READY' ? <p className="text-sm break-words text-error">{r.problem}</p> : null}
                </div>
                <Status tone={tone}>{text}</Status>
                <div className="flex flex-wrap gap-3 sm:justify-end">
                  {r.status === 'READY' && r.there ? (
                    <DownloadForm
                      action={downloadBackup}
                      id={r.id}
                      trigger="Download"
                      label={`Download the backup from ${showStamp(r.finished_at ?? r.created_at)}`}
                      title="Download this backup?"
                      body="The file is locked with the backup key, which is kept outside this system."
                    />
                  ) : null}
                  {r.status === 'RUNNING' || r.id === good?.id ? null : (
                    <Confirm
                      trigger="Delete"
                      triggerLabel={`Delete the backup from ${showStamp(r.finished_at ?? r.created_at)}`}
                      title="Delete this backup?"
                      body="It cannot be brought back."
                      confirm="Delete"
                      danger
                      hidden={{ id: r.id }}
                      action={deleteBackup}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div data-tour="backups-list">
          <Empty>No backups yet.</Empty>
        </div>
      )}
      <Pager path="/admin/backups" query={{}} page={shown.page} total={shown.total} size={SIZE} />
    </>
  );
}
