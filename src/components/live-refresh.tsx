'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Redraws the page when the queue changes. Falls back to checking every 15 seconds, only while the page is visible. */
export function LiveRefresh({ url }: { url: string }) {
  const router = useRouter();
  const [live, setLive] = useState(true);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState === 'visible') router.refresh();
      }, 150);
    };
    const source = new EventSource(url);
    source.addEventListener('changed', refresh);
    source.onopen = () => {
      // After a gap, catch up on anything missed.
      if (connected) refresh();
      connected = true;
      setLive(true);
    };
    source.onerror = () => setLive(false);
    const poll = setInterval(() => {
      if (source.readyState !== EventSource.OPEN) refresh();
    }, 15_000);
    const seen = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', seen);
    return () => {
      source.close();
      clearInterval(poll);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [url, router]);
  return live ? null : (
    <p role="status" className="mb-4 border-s-4 border-accent ps-3 text-sm">
      Connection is slow. Still checking every 15 seconds.
    </p>
  );
}
