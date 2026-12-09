'use client';
import { DatabaseBackup } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect } from 'react';
import { backUpNow } from '@/app/admin/backup-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';

export function BackupNow({ busy }: { busy: boolean }) {
  const [state, run] = useActionState(backUpNow, {});
  const router = useRouter();
  // While one is being made, look again every few seconds.
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(t);
  }, [busy, router]);
  if (busy)
    return (
      <p role="status" className="panel flex items-center gap-3 p-pad font-semibold">
        <span className="loading loading-spinner loading-sm" aria-hidden /> Making the backup. Everyone can keep working.
      </p>
    );
  return (
    <form action={run} className="panel grid gap-4 p-pad sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" noValidate>
      <Field name="note" label="Note (if any)" placeholder="Before the update" autoComplete="off" maxLength={100} state={state} />
      <Submit className="btn btn-primary" pending="Asking">
        <DatabaseBackup className="size-4" aria-hidden /> Back up now
      </Submit>
      <FormMessage state={state} />
    </form>
  );
}
