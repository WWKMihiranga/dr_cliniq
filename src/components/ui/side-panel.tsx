'use client';
import { X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

/**
 * A form that opens beside the page instead of on a page of its own. Native dialog: focus stays inside and Escape closes it.
 * What was typed is kept if it is closed by mistake. Saving moves on the same way the full page does.
 */
export function SidePanel({
  trigger,
  triggerClass = 'btn btn-plain',
  title,
  sub,
  tour,
  children,
}: {
  trigger: React.ReactNode;
  triggerClass?: string;
  title: string;
  sub?: string;
  tour?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button
        type="button"
        data-tour={tour}
        className={triggerClass}
        onClick={() => {
          setOpened(true);
          ref.current?.showModal();
        }}
      >
        {trigger}
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click on the dimmed page closes it; Escape already does the same from the keyboard */}
      <dialog ref={ref} className="side" aria-labelledby={id} onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
        <div className="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-4 border-b border-base-300 bg-base-100 ps-pad pe-3">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            aria-label="Close"
            className="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-base-200"
            onClick={() => ref.current?.close()}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="side-body p-pad">
          {sub ? <p className="mb-5 text-mute">{sub}</p> : null}
          {opened ? children : null}
        </div>
      </dialog>
    </>
  );
}
