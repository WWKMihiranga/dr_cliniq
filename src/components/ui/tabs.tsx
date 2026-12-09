'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function Tabs({ items, label }: { items: { href: string; text: string; active: boolean }[]; label: string }) {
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
    <nav ref={bar} aria-label={label} className="mb-6 flex gap-6 overflow-x-auto border-b border-base-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? 'page' : undefined}
          className={`-mb-px min-h-11 content-center border-b-3 whitespace-nowrap ${i.active ? 'border-primary font-bold' : 'border-transparent text-mute hover:text-base-content'}`}
        >
          {i.text}
        </Link>
      ))}
    </nav>
  );
}
