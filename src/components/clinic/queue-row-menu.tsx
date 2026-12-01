'use client';
import { Ellipsis } from 'lucide-react';
import { useActionState, useEffect, useId, useRef } from 'react';
import { queueStep } from '@/app/clinic/queue-actions';
import { FormMessage } from '@/components/ui/form';

/** Less common steps stay behind one button, so the list is calm. */
export function RowMenu({ id, name, number }: { id: string; name: string; number: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const [state, run] = useActionState(queueStep, {});
  useEffect(() => {
    if (state.ok) ref.current?.close();
  }, [state]);
  return (
    <>
      <button
        type="button"
        aria-label={`More for ${name}`}
        className="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-base-200"
        onClick={() => {
          ref.current?.showModal();
          heading.current?.focus(); // not the text box, which would open the phone keyboard
        }}
      >
        <Ellipsis className="size-5" aria-hidden />
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={title}>
        <form action={run} className="grid gap-4 p-6">
          <h2 ref={heading} id={title} tabIndex={-1} className="outline-none">
            {number} {name}
          </h2>
          <input type="hidden" name="id" value={id} />
          <label className="grid gap-1.5 font-semibold">
            Why? (if any)
            <input name="reason" className="input font-normal" maxLength={300} autoComplete="off" />
          </label>
          <FormMessage state={state} />
          <div className="grid gap-3">
            <button type="submit" name="move" value="skip" className="btn btn-plain">
              Not here, skip for now
            </button>
            <button type="submit" name="move" value="hold" className="btn btn-plain">
              Put on hold
            </button>
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
