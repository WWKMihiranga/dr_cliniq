'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function Tabs({ items, label, tour }: { items: { href: string; text: string; active: boolean }[]; label: string; tour?: string }) {
  const bar = useRef<HTMLElement>(null);
  const at = items.find((i) => i.active)?.href;
  // On a phone the chosen tab may be past the edge.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the chosen tab changes
  useEffect(() => {
    const on = bar.current?.querySelector<HTMLElement>('[aria-current]');
    if (bar.current && on && on.offsetLeft + on.offsetWidth - bar.current.offsetLeft > bar.current.clientWidth)
      bar.current.scrollLeft = on.offsetLeft - bar.current.offsetLeft - 48;
  }, [at]);
  return (
    // One soft track with the open tab raised in it. Phones scroll it sideways, wider screens wrap it.
    <nav
      ref={bar}
      aria-label={label}
      data-tour={tour}
      className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-base-300 bg-base-200 p-1 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
    >
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? 'page' : undefined}
          className={`min-h-11 shrink-0 content-center rounded-lg px-4 whitespace-nowrap ${i.active ? 'bg-base-100 font-semibold text-base-content shadow-sm ring-1 ring-base-300' : 'text-mute hover:bg-base-100/60 hover:text-base-content'}`}
        >
          {i.text}
        </Link>
      ))}
    </nav>
  );
}
