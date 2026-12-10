'use client';
import {
  Banknote,
  BookOpen,
  Building2,
  Calculator,
  CalendarDays,
  ChartColumn,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Compass,
  Contact,
  DatabaseBackup,
  Download,
  House,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  MessageSquareText,
  NotebookPen,
  PenLine,
  ReceiptText,
  Route,
  Settings,
  Stethoscope,
  Sun,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import { guideDone, guideWelcomed } from '@/app/guide-actions';
import type { GuideScope } from '@/lib/guide/types';
import { Pip } from './pip';

// The tour, and every step's words, load only when someone starts it. Daily screens never pay for them.
const Tour = dynamic(() => import('./tour').then((m) => m.Tour), { ssr: false });

export type Portal = 'clinic' | 'admin';
export type ListItem = { id: string; title: string; sub: string; minutes: number };
export type Running = { ids: string[]; s: number; i: number };

const KEY = 'kq-tour';
const OPEN = 'guide:open';
const START = 'guide:start';

/** Kept for this tab only, so the tour carries on across pages and a reload, but never follows into another day. */
const saved = (): Running | null => {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return r && Array.isArray(r.ids) && r.ids.length ? r : null;
  } catch {
    return null;
  }
};
const save = (r: Running | null) => {
  try {
    if (r) sessionStorage.setItem(KEY, JSON.stringify(r));
    else sessionStorage.removeItem(KEY);
  } catch {}
};

/**
 * Opens the Guide list, from the top bar. On bigger screens Pip offers help in a quiet pill; on a phone, Pip's face alone.
 * The pill is outlined, not filled, so it never competes with the page's own main button.
 */
export function GuideButton() {
  return (
    <button
      type="button"
      data-tour="guide"
      onClick={() => dispatchEvent(new Event(OPEN))}
      className="flex size-11 cursor-pointer items-center justify-center gap-2 rounded-full transition-colors md:me-1 md:h-10 md:w-auto md:border md:border-base-300 md:bg-base-100 md:ps-1 md:pe-4 md:hover:border-primary/50"
    >
      <Pip pose="wave" className="size-8 flex-none" />
      <span className="text-sm whitespace-nowrap max-md:sr-only">
        <span className="text-mute">Need help?</span> <span className="font-semibold">Ask Pip</span>
      </span>
    </button>
  );
}

/** Each section's picture in the Guide list: the same icon as its place in the menu, where it has one. */
const ICONS: Record<string, LucideIcon> = {
  around: Compass,
  account: UserRound,
  today: House,
  bookings: ClipboardList,
  patients: Contact,
  queue: ListOrdered,
  cashier: Banknote,
  till: Calculator,
  bills: ReceiptText,
  reports: ChartColumn,
  doctors: Stethoscope,
  team: UsersRound,
  settings: Settings,
  messages: MessageSquareText,
  data: Download,
  day: Sun,
  seeing: ListOrdered,
  notes: NotebookPen,
  signing: PenLine,
  calendar: CalendarDays,
  clinics: Building2,
  sms: MessageSquareText,
  backups: DatabaseBackup,
  lists: ListChecks,
};

/** On the manual's front page: opens the Guide list, to take the tour or a part of it. */
export function TourButton() {
  return (
    <button type="button" className="btn btn-primary" onClick={() => dispatchEvent(new Event(OPEN))}>
      <Route className="size-4" aria-hidden /> Take the tour
    </button>
  );
}

/** "Show me with Pip" on a manual page: runs just that section. */
export function ShowMe({ section }: { section: string }) {
  return (
    <button type="button" className="btn btn-plain" onClick={() => dispatchEvent(new CustomEvent(START, { detail: [section] }))}>
      <Pip pose="point" className="size-6" /> Show me with Pip
    </button>
  );
}

export function Guide({
  portal,
  scope,
  list,
  welcomed,
  done: first,
}: {
  portal: Portal;
  scope: GuideScope;
  list: ListItem[];
  welcomed: boolean;
  done: string[];
}) {
  const menu = useRef<HTMLDialogElement>(null);
  const hello = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [done, setDone] = useState(first);
  const [run, setRun] = useState<Running | null>(null);
  const [, go] = useTransition();
  const manual = portal === 'clinic' ? '/clinic/guide' : '/admin/guide';
  const left = list.filter((s) => !done.includes(s.id));
  const next = left[0];

  const start = useCallback(
    (ids: string[]) => {
      const known = ids.filter((id) => list.some((s) => s.id === id));
      if (!known.length) return;
      menu.current?.close();
      hello.current?.close();
      const r = { ids: known, s: 0, i: 0 };
      save(r);
      setRun(r);
    },
    [list],
  );

  useEffect(() => {
    const now = saved();
    if (now) setRun(now);
    // First time in this portal for this job, and not already part-way through a tour.
    else if (!welcomed) hello.current?.showModal();
    const open = () => menu.current?.showModal();
    const begin = (e: Event) => start((e as CustomEvent<string[]>).detail);
    addEventListener(OPEN, open);
    addEventListener(START, begin);
    return () => {
      removeEventListener(OPEN, open);
      removeEventListener(START, begin);
    };
  }, [welcomed, start]);

  const answered = () => go(() => guideWelcomed(portal));
  const move = (r: Running) => {
    save(r);
    setRun(r);
  };
  const finished = (id: string) => {
    setDone((d) => (d.includes(id) ? d : [...d, id]));
    go(() => guideDone(portal, id));
  };
  const stop = () => {
    save(null);
    setRun(null);
  };

  return (
    <>
      <dialog ref={hello} className="sheet" aria-labelledby={`${heading}-hello`} onClose={answered}>
        <div className="grid gap-5 p-6">
          <div className="flex items-end gap-4">
            <Pip pose="wave" className="pip-in size-20" />
            <p className="rounded-xl bg-base-200 px-4 py-3">
              <strong id={`${heading}-hello`} className="block">
                Hi, I’m Pip.
              </strong>
              I’ll show you around. It takes about{' '}
              {Math.max(
                2,
                list.reduce((n, s) => n + s.minutes, 0),
              )}{' '}
              minutes, and you can stop at any time.
            </p>
          </div>
          <div className="actions">
            <button type="button" className="btn btn-primary sm:order-2" onClick={() => start(list.map((s) => s.id))}>
              Show me around
            </button>
            <button type="button" className="btn btn-plain sm:order-1" onClick={() => hello.current?.close()}>
              Not now
            </button>
          </div>
          <p className="text-center text-sm text-mute">You can start it again from Ask Pip, at the top, whenever you like.</p>
        </div>
      </dialog>

      <dialog ref={menu} className="sheet guide-menu" aria-labelledby={`${heading}-menu`}>
        {/* Only the list scrolls: who, where you are, and what to do next stay at the top. */}
        <div className="flex max-h-[min(85dvh,46rem)] flex-col">
          <div className="flex-none border-b border-base-300 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Pip pose="point" className="size-12 flex-none" />
              <div className="min-w-0 flex-1">
                <h2 id={`${heading}-menu`}>Guide</h2>
                <p className="text-sm text-mute">
                  {left.length === 0
                    ? 'You have seen every part. Take any of them again.'
                    : next && left.length < list.length
                      ? `Next up: ${next.title}, ${next.minutes} min`
                      : 'Pick a part, or take the whole tour.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                className="-me-2 -mt-1 grid size-11 flex-none cursor-pointer place-items-center rounded-lg text-mute hover:bg-base-200 hover:text-base-content"
                onClick={() => menu.current?.close()}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3 text-sm">
              <span className="guide-progress" aria-hidden>
                <span style={{ transform: `scaleX(${list.length ? (list.length - left.length) / list.length : 0})` }} />
              </span>
              <span className="whitespace-nowrap text-mute">
                {list.length - left.length} of {list.length} done
              </span>
            </div>
            <div className="actions mt-4">
              <button
                type="button"
                className="btn btn-primary sm:order-2"
                onClick={() => start(left.length && left.length < list.length ? left.map((s) => s.id) : list.map((s) => s.id))}
              >
                <Route className="size-4" aria-hidden />
                {left.length === list.length ? 'Take the tour' : left.length ? 'Carry on the tour' : 'Take it again'}
              </button>
              <Link href={manual} className="btn btn-plain sm:order-1" onClick={() => menu.current?.close()}>
                <BookOpen className="size-4" aria-hidden /> Open the manual
              </Link>
            </div>
          </div>
          <ul className="grid min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:grid-cols-2 sm:gap-x-2 sm:px-4">
            {list.map((s) => {
              const Icon = ICONS[s.id] ?? CircleHelp;
              const seen = done.includes(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => start([s.id])}
                    className="flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-base-200"
                  >
                    <span className="grid size-10 flex-none place-items-center rounded-lg bg-base-200 text-primary">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold leading-snug">{s.title}</span>
                      <span className="block truncate text-sm text-mute">{s.sub}</span>
                    </span>
                    {seen ? (
                      <span className="flex-none text-success">
                        <CircleCheck className="size-5" aria-hidden />
                        <span className="sr-only">Done</span>
                      </span>
                    ) : (
                      <span className="flex-none text-sm whitespace-nowrap text-mute">{s.minutes} min</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>

      {run ? (
        <Tour
          scope={scope}
          run={run}
          manual={manual}
          onMove={move}
          onDone={finished}
          onEnd={stop}
          onMenu={() => {
            stop();
            menu.current?.showModal();
          }}
        />
      ) : null}
    </>
  );
}
