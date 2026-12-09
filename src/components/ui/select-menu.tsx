'use client';

import { Check } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Item = { value: string; label: string; disabled: boolean };
type Open = { select: HTMLSelectElement; items: Item[]; at: number; label: string };

const GAP = 6;
const MOST = 288; // 18rem

/** Our list only takes over for a mouse or trackpad; a phone or touch screen keeps its own picker. */
const fine = () => window.matchMedia('(pointer: fine)').matches;
const ours = (t: EventTarget | null): t is HTMLSelectElement =>
  t instanceof HTMLSelectElement && t.classList.contains('select') && !t.multiple && t.size <= 1 && !t.disabled;
const nameOf = (s: HTMLSelectElement) => s.getAttribute('aria-label') ?? s.labels?.[0]?.textContent?.trim() ?? 'Choices';
const step = (items: Item[], from: number, by: number) => {
  for (let i = from + by; i >= 0 && i < items.length; i += by) if (items[i]?.disabled === false) return i;
  return from;
};

/**
 * Every `select.select` in the app opens this list when used with a mouse or the keyboard on a computer.
 * The real select stays in the form and keeps its name and value, so saving and filtering work as before.
 */
export function SelectMenu() {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const typed = useRef({ text: '', at: 0 });
  // A press on the select that closed the list must not open it again straight away.
  const closedAt = useRef(0);

  const close = useCallback((refocus = true) => {
    setOpen((o) => {
      if (o) {
        o.select.removeAttribute('aria-expanded');
        if (refocus) o.select.focus({ preventScroll: true });
      }
      return null;
    });
    closedAt.current = performance.now();
  }, []);

  const show = useCallback((select: HTMLSelectElement) => {
    const items = [...select.options].map((o) => ({ value: o.value, label: o.label, disabled: o.disabled }));
    if (!items.length) return;
    select.setAttribute('aria-expanded', 'true');
    setOpen({ select, items, at: Math.max(0, select.selectedIndex), label: nameOf(select) });
  }, []);

  const choose = useCallback(
    (i: number) => {
      if (!open || open.items[i]?.disabled) return;
      const { select } = open;
      if (select.selectedIndex !== i) {
        select.selectedIndex = i;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      close();
    },
    [open, close],
  );

  // Watch every select on the page, so the 2 shared components need no change.
  useEffect(() => {
    const press = (e: PointerEvent | MouseEvent) => {
      if (!ours(e.target) || ('pointerType' in e && e.pointerType !== 'mouse') || e.button !== 0) return;
      e.preventDefault();
      if (e.type !== 'pointerdown') return;
      const select = e.target;
      select.focus({ preventScroll: true });
      if (performance.now() - closedAt.current > 150) show(select);
    };
    const key = (e: KeyboardEvent) => {
      if (!ours(e.target) || !fine()) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp' || (e.altKey && e.key === 'ArrowDown')) {
        e.preventDefault();
        show(e.target);
      }
    };
    // Mouse presses from a pen or finger still reach the select as usual.
    let mouse = false;
    const down = (e: PointerEvent) => {
      mouse = e.pointerType === 'mouse';
      press(e);
    };
    const mousedown = (e: MouseEvent) => mouse && ours(e.target) && e.preventDefault();
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('mousedown', mousedown, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('mousedown', mousedown, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [show]);

  // Place the list under the select, or above it when there is more room there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a list opens, not on every highlight
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    el.showPopover?.();
    const r = open.select.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP * 2;
    const above = r.top - GAP * 2;
    const up = below < Math.min(el.scrollHeight, MOST) && above > below;
    el.style.left = `${Math.max(GAP, Math.min(r.left, window.innerWidth - Math.max(r.width, 192) - GAP))}px`;
    el.style.minWidth = `${Math.max(r.width, 192)}px`;
    el.style.maxWidth = `${Math.max(r.width, Math.min(480, window.innerWidth - GAP * 2))}px`;
    el.style.maxHeight = `${Math.min(MOST, up ? above : below)}px`;
    el.style.top = up ? 'auto' : `${r.bottom + GAP}px`;
    el.style.bottom = up ? `${window.innerHeight - r.top + GAP}px` : 'auto';
    el.dataset.up = up ? 'true' : 'false';
    el.focus({ preventScroll: true });
    el.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open?.select, open?.items]);

  // The highlighted row stays in view while moving with the keys.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the highlighted row matters here
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${open.at}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open?.at]);

  // A press elsewhere, scrolling the page or resizing closes it, like the browser's own list.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (list.current?.contains(e.target as Node)) return;
      if (e.target === open.select) {
        e.preventDefault();
        close();
        return;
      }
      close(false);
    };
    const scroll = (e: Event) => !list.current?.contains(e.target as Node) && close(false);
    const resize = () => close(false);
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [open, close]);

  if (!open) return null;
  const move = (at: number) => setOpen((o) => (o ? { ...o, at } : o));
  // Inside an open dialog the list must belong to it, or the dialog would make it unclickable.
  return createPortal(
    <div
      ref={list}
      id={`${id}-list`}
      popover="manual"
      role="listbox"
      tabIndex={-1}
      aria-label={open.label}
      aria-activedescendant={`${id}-${open.at}`}
      className="pick panel fixed z-50 m-0 overflow-y-auto p-1.5 shadow-lg outline-none"
      onKeyDown={(e) => {
        const { items, at } = open;
        if (e.key === 'ArrowDown') move(step(items, at, 1));
        else if (e.key === 'ArrowUp') move(step(items, at, -1));
        else if (e.key === 'Home') move(step(items, -1, 1));
        else if (e.key === 'End') move(step(items, items.length, -1));
        else if (e.key === 'Enter' || e.key === ' ') choose(at);
        else if (e.key === 'Escape') close();
        else if (e.key === 'Tab') {
          close(false);
          open.select.focus({ preventScroll: true });
          return;
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // Typing a few letters jumps to the first choice that starts with them.
          const now = performance.now();
          typed.current.text = now - typed.current.at < 700 ? typed.current.text + e.key.toLowerCase() : e.key.toLowerCase();
          typed.current.at = now;
          const hit = items.findIndex((it) => !it.disabled && it.label.toLowerCase().startsWith(typed.current.text));
          if (hit >= 0) move(hit);
        } else return;
        e.preventDefault();
      }}
    >
      {open.items.map((it, i) => {
        const chosen = i === open.select.selectedIndex;
        return (
          <div
            key={it.value}
            id={`${id}-${i}`}
            data-i={i}
            role="option"
            aria-selected={chosen}
            aria-disabled={it.disabled || undefined}
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 ${it.disabled ? 'cursor-default text-mute opacity-60' : 'cursor-pointer'} ${i === open.at ? 'bg-base-200' : ''} ${chosen ? 'font-semibold' : ''}`}
            onPointerMove={() => i !== open.at && !it.disabled && move(i)}
            tabIndex={-1}
            onClick={() => choose(i)}
            onKeyDown={(e) => e.key === 'Enter' && choose(i)}
          >
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {chosen ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : <span className="size-4 shrink-0" />}
          </div>
        );
      })}
    </div>,
    open.select.closest('dialog') ?? document.body,
  );
}
