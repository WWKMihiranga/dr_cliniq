'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

type Hints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };

/** Phones, older devices, data-saver and reduced-motion visitors keep the picture. */
function canRun3d(): boolean {
  const n = navigator as Hints;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (!matchMedia('(min-width: 64rem) and (pointer: fine)').matches) return false;
  if (n.connection?.saveData || /2g|3g/.test(n.connection?.effectiveType ?? '')) return false;
  return (n.deviceMemory ?? 4) >= 4 && n.hardwareConcurrency >= 4;
}

export function ClinicScene() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!canRun3d()) return;
    let stop = () => {};
    let gone = false;
    const begin = () => {
      import('./scene')
        .then(({ startScene }) => {
          if (gone || !canvas.current) return;
          stop = startScene(canvas.current);
          setLive(true);
        })
        .catch(() => {});
    };
    // Safari has no requestIdleCallback.
    const hasIdle = 'requestIdleCallback' in window;
    const idle = hasIdle ? requestIdleCallback(begin, { timeout: 3000 }) : setTimeout(begin, 1200);
    return () => {
      gone = true;
      if (hasIdle) cancelIdleCallback(Number(idle));
      else clearTimeout(idle);
      stop();
    };
  }, []);
  return (
    <div className="relative aspect-[6/5] w-full" data-live={live || undefined}>
      <Image
        src="/img/clinic.webp"
        alt="A small clinic with people waiting in a line at the door"
        fill
        preload
        sizes="(min-width: 64rem) 40rem, 100vw"
        className={`object-contain ${live ? 'invisible' : ''}`}
      />
      <canvas ref={canvas} aria-hidden className={`absolute inset-0 size-full ${live ? '' : 'invisible'}`} />
    </div>
  );
}
