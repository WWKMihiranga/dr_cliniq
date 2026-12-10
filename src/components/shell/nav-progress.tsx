'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** A thin bar under the header while the next page is on its way: pages showing one record have no loading screen. */
export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const [busy, setBusy] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address is the signal that the page arrived.
  useEffect(() => setBusy(false), [path, search]);

  useEffect(() => {
    // Capture runs before the link takes over the click.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      setBusy(true);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!busy) return;
    const stop = setTimeout(() => setBusy(false), 15_000);
    return () => clearTimeout(stop);
  }, [busy]);

  return busy ? <div className="nav-busy" aria-hidden /> : null;
}
