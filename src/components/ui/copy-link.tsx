'use client';
import { Check, Copy } from 'lucide-react';
import { useActionState, useState } from 'react';
import type { ActionState } from '@/lib/action-state';
import { FormMessage, Submit } from './form';

export function CopyLink({ action, id, ask }: { action: (prev: ActionState, form: FormData) => Promise<ActionState>; id: string; ask: string }) {
  const [state, run] = useActionState(action, {});
  const [copied, setCopied] = useState(false);
  if (state.link) {
    return (
      <div role="status" className="grid gap-2 border-s-4 border-success ps-4">
        <code data-testid="track-link" className="text-sm break-all">
          {state.link}
        </code>
        <button
          type="button"
          className="btn btn-plain justify-self-start"
          onClick={() =>
            navigator.clipboard.writeText(state.link ?? '').then(
              () => setCopied(true),
              () => {},
            )
          }
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    );
  }
  return (
    <form action={run} className="grid justify-items-start gap-3">
      <input type="hidden" name="id" value={id} />
      <FormMessage state={state} />
      <Submit className="btn btn-plain">{ask}</Submit>
    </form>
  );
}
