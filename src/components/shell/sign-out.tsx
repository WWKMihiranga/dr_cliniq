'use client';

import { LogOut } from 'lucide-react';
import { useId, useRef } from 'react';
import { Submit } from '@/components/ui/form';

/** Signing out asks once first, so a stray tap does not end the session. */
export function SignOut({ action, compact }: { action: () => Promise<void>; compact?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      {compact ? (
        <button
          type="button"
          aria-label="Sign out"
          data-tour="sign-out"
          className="nudge grid size-11 cursor-pointer place-items-center rounded-lg"
          onClick={() => ref.current?.showModal()}
        >
          <LogOut className="size-5" aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          data-tour="sign-out"
          className="nudge -ms-2 mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 font-semibold hover:bg-white/12"
          onClick={() => ref.current?.showModal()}
        >
          Sign out <LogOut className="size-4" aria-hidden />
        </button>
      )}
      <dialog ref={ref} className="sheet text-base-content" aria-labelledby={id}>
        <form action={action} className="grid gap-4 p-6">
          <h2 id={id}>Are you sure you want to sign out?</h2>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <Submit className="btn btn-primary">Sign out</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}
