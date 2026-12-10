'use client';
import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { TOURS } from '@/lib/guide/tours';
import type { GuideScope, Section, Step } from '@/lib/guide/types';
import type { Running } from './guide';
import { Pip } from './pip';

type Spot = { x: number; y: number; w: number; h: number };
type Place = { left: number; top: number; width: number; arrow: { x: number; side: 'top' | 'bottom' } | null };

const GAP = 14;
const EDGE = 12;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resolves once the page has stopped scrolling (the same position for a few frames), or after 1.5s. */
async function settled(alive: () => boolean) {
  let last = -1;
  let still = 0;
  for (let n = 0; n < 90 && alive() && still < 4; n++) {
    await new Promise((r) => requestAnimationFrame(r));
    still = Math.abs(scrollY - last) < 1 ? still + 1 : 0;
    last = scrollY;
  }
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The address now, with the query only when the step's address has one. */
const here = (page: string) => (page.includes('?') ? location.pathname + location.search === page : location.pathname === page.split('?')[0]);

/** The first marked element of these that is on screen. A menu item has a sidebar place and a bottom-bar place; only one shows. */
function find(target: Step['target']): HTMLElement | null {
  for (const name of ([] as string[]).concat(target ?? []))
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`))
      if (el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') return el;
  return null;
}
async function waitFor<T>(get: () => T | null, ms: number, alive: () => boolean): Promise<T | null> {
  for (let t = 0; t < ms && alive(); t += 100) {
    const v = get();
    if (v) return v;
    await sleep(100);
  }
  return alive() ? get() : null;
}

/** In the top bar, the sidebar or the bottom bar: always on screen, so never scrolled to. */
function pinned(el: HTMLElement) {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) if (/^(sticky|fixed)$/.test(getComputedStyle(n).position)) return true;
  return false;
}

/** The step that says where this one happens: the nearest one at or before it that names a page or a link to follow. */
const anchorOf = (section: Section, i: number) => section.steps.slice(0, i + 1).findLast((s) => s.page || s.follow);

/**
 * Pip's tour. A full-screen native dialog sits over the page: focus stays in Pip's card, Escape skips, and nothing
 * underneath can be pressed by mistake. Only the part being explained shows through, with an amber ring around it.
 */
export function Tour({
  scope,
  run,
  manual,
  onMove,
  onDone,
  onEnd,
  onMenu,
}: {
  scope: GuideScope;
  run: Running;
  manual: string;
  onMove: (r: Running) => void;
  onDone: (id: string) => void;
  onEnd: () => void;
  onMenu: () => void;
}) {
  const router = useRouter();
  const go = useRef(router);
  go.current = router;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // What was found, and for which step. A new step is never "ready" with the last one's highlight, not even for a frame.
  const [found, setFound] = useState<{ key: string; target: Step['target'] | null } | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const sections = run.ids.map((s) => TOURS[scope].find((x) => x.id === s)).filter((s): s is Section => Boolean(s));
  const section = sections[run.s];
  const step = section?.steps[run.i];
  const over = !section;
  const key = `${run.ids.join()}|${run.s}|${run.i}`;
  const ready = found?.key === key;
  const target = ready ? found.target : null;

  // Measures the highlight and puts the card beside it: below, else above, else over the bottom of the screen.
  const layout = useCallback(() => {
    const vw = document.documentElement.clientWidth;
    const vh = innerHeight;
    const narrow = vw < 640;
    const width = narrow ? vw - 2 * EDGE : Math.min(352, vw - 2 * EDGE);
    const height = card.current?.offsetHeight ?? 220;
    const el = target ? find(target) : null;
    if (!el) {
      setSpot(null);
      setPlace({ left: (vw - width) / 2, top: Math.max(EDGE, (vh - height) / 2), width, arrow: null });
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) {
      // Out of sight for a moment (still scrolling): keep the card readable in the middle.
      setSpot(null);
      setPlace({ left: (vw - width) / 2, top: Math.max(EDGE, (vh - height) / 2), width, arrow: null });
      return;
    }
    const pad = 6;
    const y = Math.max(4, r.top - pad);
    const s = { x: Math.max(4, r.left - pad), y, w: Math.min(vw - 8, r.width + 2 * pad), h: Math.max(0, Math.min(vh - 4, r.bottom + pad) - y) };
    setSpot(s);
    const left = narrow ? EDGE : Math.min(Math.max(s.x + s.w / 2 - width / 2, EDGE), vw - width - EDGE);
    const middle = Math.min(Math.max(s.x + s.w / 2 - left, 20), width - 20);
    if (vh - (s.y + s.h) >= height + GAP + EDGE) setPlace({ left, top: s.y + s.h + GAP, width, arrow: { x: middle, side: 'top' } });
    else if (s.y >= height + GAP + EDGE) setPlace({ left, top: s.y - GAP - height, width, arrow: { x: middle, side: 'bottom' } });
    else setPlace({ left, top: vh - height - EDGE, width, arrow: null });
  }, [target]);

  useEffect(() => {
    dialog.current?.showModal();
    // Going Back in the browser means the person wants the page, not the tour.
    const leave = () => onEnd();
    addEventListener('popstate', leave);
    return () => removeEventListener('popstate', leave);
  }, [onEnd]);

  // Each step: go where it happens, wait for the thing to explain, bring it into view. Runs once per step shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the step is fully described by its key
  useEffect(() => {
    if (!section || !step) return;
    let live = true;
    const alive = () => live;
    (async () => {
      const anchor = anchorOf(section, run.i);
      const away = anchor?.follow && location.pathname.includes(anchor.follow.match);
      if (anchor?.page && !away && !here(anchor.page)) {
        go.current.push(anchor.page, { scroll: false });
        await waitFor(() => here(anchor.page!) || null, 8000, alive);
      }
      if (anchor?.follow && !away) {
        const area = await waitFor(() => find(anchor.follow!.target), 2500, alive);
        const href = area?.querySelector(`a[href*="${anchor.follow.match}"]`)?.getAttribute('href');
        if (href) {
          go.current.push(href, { scroll: false });
          await waitFor(() => location.pathname.includes(anchor.follow!.match) || null, 8000, alive);
        }
      }
      const el = step.target ? await waitFor(() => find(step.target), 3000, alive) : null;
      if (!live) return;
      if (el && !pinned(el)) {
        // Only the page itself scrolls, and only as far as it can. scrollIntoView would also pan a phone's view and leave a gap.
        const r = el.getBoundingClientRect();
        const top = 80; // under the top bar
        const bottom = innerHeight - (innerWidth < 768 ? 64 : 0) - 8; // above a phone's bottom bar
        if (r.top < top || r.bottom > bottom) {
          const want = r.height > bottom - top ? r.top - top : r.top - (top + bottom - r.height) / 2;
          const most = document.documentElement.scrollHeight - innerHeight;
          const to = Math.min(Math.max(0, scrollY + want), most);
          if (Math.abs(to - scrollY) > 2) {
            // A short glide reads well; a long one (a phone's time list) would take seconds, so it jumps.
            const far = Math.abs(to - scrollY) > innerHeight * 1.5;
            scrollTo({ top: to, behavior: calm() || far ? 'auto' : 'smooth' });
            await settled(alive);
          }
        }
      }
      if (!live) return;
      setFound({ key, target: el ? step.target : null });
    })();
    return () => {
      live = false;
    };
  }, [key]);

  // Keep the highlight on its thing while the page scrolls, resizes, or a live queue redraws it.
  useLayoutEffect(() => {
    if (!ready && !over) return;
    layout();
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    };
    addEventListener('resize', soon);
    addEventListener('scroll', soon, true);
    const check = setInterval(soon, 600);
    const watch = new ResizeObserver(soon);
    if (card.current) watch.observe(card.current);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', soon);
      removeEventListener('scroll', soon, true);
      clearInterval(check);
      watch.disconnect();
    };
  }, [ready, over, layout]);

  useEffect(() => {
    if (ready || over) next.current?.focus({ preventScroll: true });
  }, [ready, over]);

  const forward = () => {
    if (!section) return;
    if (run.i + 1 < section.steps.length) return onMove({ ...run, i: run.i + 1 });
    onDone(section.id);
    onMove({ ...run, s: run.s + 1, i: 0 });
  };
  const backward = () => {
    if (run.i > 0) return onMove({ ...run, i: run.i - 1 });
    const before = sections[run.s - 1];
    if (before) onMove({ ...run, s: run.s - 1, i: before.steps.length - 1 });
  };
  const first = run.s === 0 && run.i === 0;
  const last = run.s === sections.length - 1 && section && run.i === section.steps.length - 1;

  return (
    <dialog
      ref={dialog}
      className="tour"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(e) => {
        e.preventDefault();
        onEnd();
      }}
      onKeyDown={(e) => {
        if (over || !ready) return;
        if (e.key === 'ArrowRight') forward();
        else if (e.key === 'ArrowLeft' && !first) backward();
      }}
    >
      {spot && ready && !over ? (
        <div className="tour-spot" style={{ transform: `translate(${spot.x}px, ${spot.y}px)`, width: spot.w, height: spot.h }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div
        ref={card}
        className="tour-card"
        data-busy={!ready && !over ? '' : undefined}
        style={place ? { transform: `translate(${place.left}px, ${place.top}px)`, width: place.width } : { visibility: 'hidden' }}
      >
        {place?.arrow && ready && !over ? <span className="tour-arrow" data-side={place.arrow.side} style={{ left: place.arrow.x }} aria-hidden /> : null}
        {over ? (
          <div className="grid justify-items-center gap-2 pt-1 text-center">
            <Pip pose="cheer" className="pip-in size-20" />
            <h2 id={`${id}-title`}>{sections.length > 1 ? 'You’re all set' : `${sections[0]?.title ?? 'That part'}: done`}</h2>
            <p id={`${id}-text`} className="text-mute">
              Press Ask Pip whenever you need me. The manual has every step written down.
            </p>
            <div className="mt-3 grid w-full gap-3 sm:grid-cols-[1fr_auto]">
              {sections.length > 1 ? (
                <Link href={manual} className="btn btn-plain" onClick={onEnd}>
                  <BookOpen className="size-4" aria-hidden /> Open the manual
                </Link>
              ) : (
                <button type="button" className="btn btn-plain" onClick={onMenu}>
                  Back to Guide
                </button>
              )}
              <button ref={next} type="button" className="btn btn-primary sm:px-7" onClick={onEnd}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-1.5 flex items-center gap-2.5 text-[0.8125rem] text-mute">
              <Pip pose="point" className="size-8" />
              <span>
                Pip · {section.title}
                {section.steps.length > 1 ? `, ${run.i + 1} of ${section.steps.length}` : ''}
              </span>
            </div>
            <h2 id={`${id}-title`}>{step?.title}</h2>
            <p id={`${id}-text`} className="mt-1 text-mute" aria-live="polite">
              {step?.text}
            </p>
            {section.steps.length > 1 ? (
              <div className="mt-4 flex gap-1" aria-hidden>
                {section.steps.map((s, i) => (
                  <span key={s.title + String(i)} className={`h-1 flex-1 rounded-full ${i <= run.i ? 'bg-base-content' : 'bg-base-300'}`} />
                ))}
              </div>
            ) : null}
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                className="me-auto min-h-11 cursor-pointer px-1 text-mute underline underline-offset-3 hover:text-base-content"
                onClick={onEnd}
              >
                {sections.length > 1 ? 'Skip tour' : 'Skip'}
              </button>
              {first ? null : (
                <button type="button" className="btn btn-plain" onClick={backward}>
                  Back
                </button>
              )}
              <button ref={next} type="button" className="btn btn-primary" onClick={forward} disabled={!ready}>
                {last ? 'Finish' : 'Next'}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
