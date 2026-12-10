'use client';
import {
  Banknote,
  Building2,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  Contact,
  DatabaseBackup,
  House,
  ListChecks,
  Menu,
  MessageSquareText,
  ReceiptText,
  Settings,
  Stethoscope,
  UserRound,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const ICONS = {
  backups: DatabaseBackup,
  cashier: Banknote,
  bills: ReceiptText,
  reports: ChartColumn,
  settings: Settings,
  messages: MessageSquareText,
  bookings: ClipboardList,
  patients: Contact,
  sessions: CalendarDays,
  doctors: Stethoscope,
  home: House,
  staff: UsersRound,
  account: UserRound,
  clinics: Building2,
  lists: ListChecks,
};
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean };

function useActive(item: NavItem) {
  const path = usePathname();
  return item.exact ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);
}

function Item({ item, bar }: { item: NavItem; bar?: boolean }) {
  const active = useActive(item);
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      data-tour={`nav-${item.href.split('/').pop()}`}
      className={
        bar
          ? `grid min-h-14 flex-1 justify-items-center content-center gap-0.5 text-[0.8125rem] ${active ? 'font-bold' : 'text-mute'}`
          : 'ms-3 flex min-h-11 items-center gap-3 ps-4 font-medium'
      }
    >
      <Icon className={bar ? 'size-6' : 'size-5'} strokeWidth={active ? 2.4 : 1.9} aria-hidden />
      {item.label}
    </Link>
  );
}

/**
 * The sidebar's places. When they do not all fit (a short laptop, a zoomed page), the list scrolls: a soft fade and a
 * "More" button show there is more below, and a fade at the top once scrolled. The open page is always brought into view.
 */
export function Rail({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const list = useRef<HTMLElement>(null);
  const start = useRef<HTMLSpanElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const [edge, setEdge] = useState({ up: false, down: false });

  // Two markers, one at each end, say whether that end is out of sight. No scroll listener.
  useEffect(() => {
    const root = list.current;
    if (!root || !start.current || !end.current) return;
    const watch = new IntersectionObserver(
      (seen) =>
        setEdge((e) => {
          const next = { ...e };
          for (const s of seen) {
            if (s.target === start.current) next.up = !s.isIntersecting;
            if (s.target === end.current) next.down = !s.isIntersecting;
          }
          return next;
        }),
      { root },
    );
    watch.observe(start.current);
    watch.observe(end.current);
    return () => watch.disconnect();
  }, []);

  // Only the list moves, never the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    const root = list.current;
    const here = root?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!root || !here) return;
    const top = here.offsetTop - root.offsetTop;
    if (top < root.scrollTop) root.scrollTop = top - 8;
    else if (top + here.offsetHeight > root.scrollTop + root.clientHeight) root.scrollTop = top + here.offsetHeight - root.clientHeight + 24;
  }, [path]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <nav ref={list} className="rail flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain py-4" aria-label="Main" data-tour="nav">
        <span ref={start} className="block h-px flex-none" aria-hidden />
        {items.map((i) => (
          <Item key={i.href} item={i} />
        ))}
        <span ref={end} className="block h-px flex-none" aria-hidden />
      </nav>
      <div className="rail-fade rail-fade-up" data-on={edge.up || undefined} aria-hidden />
      <div className="rail-fade rail-fade-down" data-on={edge.down || undefined} aria-hidden />
      {edge.down ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          className="rail-more"
          onClick={() => list.current?.scrollBy({ top: list.current.clientHeight * 0.7, behavior: 'smooth' })}
        >
          More <ChevronDown className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** Five places at most. The rest open from More. */
export function BottomBar({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const more = useRef<HTMLDialogElement>(null);
  const fits = items.length <= 5;
  const shown = fits ? items : items.slice(0, 4);
  const rest = fits ? [] : items.slice(4);
  // biome-ignore lint/correctness/useExhaustiveDependencies: close whenever the page changes
  useEffect(() => more.current?.close(), [path]);
  return (
    <>
      <nav
        aria-label="Main"
        data-tour="nav"
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-base-300 bg-base-100 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {shown.map((i) => (
          <Item key={i.href} item={i} bar />
        ))}
        {rest.length ? (
          <button
            type="button"
            data-tour="nav-more"
            onClick={() => more.current?.showModal()}
            className={`grid min-h-14 flex-1 cursor-pointer content-center justify-items-center gap-0.5 text-[0.8125rem] ${rest.some((r) => path.startsWith(r.href)) ? 'font-bold' : 'text-mute'}`}
          >
            <Menu className="size-6" strokeWidth={1.9} aria-hidden />
            More
          </button>
        ) : null}
      </nav>
      {rest.length ? (
        <dialog ref={more} className="sheet" aria-label="More">
          <nav aria-label="More" className="rows py-2">
            {rest.map((i) => (
              <Link key={i.href} href={i.href} className="flex min-h-14 items-center px-6 font-semibold">
                {i.label}
              </Link>
            ))}
            <button type="button" className="min-h-14 w-full cursor-pointer px-6 text-start text-mute" onClick={() => more.current?.close()}>
              Close
            </button>
          </nav>
        </dialog>
      ) : null}
    </>
  );
}
