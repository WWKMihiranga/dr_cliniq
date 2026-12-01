'use client';
import { useEffect, useRef } from 'react';

/** Lottie tick. The plain tick stays if motion is reduced, data saving is on, or the player fails to load. */
export function SuccessAnimation() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let stop = () => {};
    let gone = false;
    Promise.all([import('lottie-web/build/player/lottie_light'), import('./success.json')])
      .then(([player, data]) => {
        if (gone || !box.current) return;
        box.current.replaceChildren();
        const anim = player.default.loadAnimation({
          container: box.current,
          renderer: 'svg',
          loop: false,
          autoplay: true,
          animationData: structuredClone(data.default),
        });
        stop = () => anim.destroy();
      })
      .catch(() => {});
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return (
    <div ref={box} className="size-24" aria-hidden>
      <svg aria-hidden="true" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="44" fill="none" stroke="#166b43" strokeWidth="5" />
        <path d="M30 52l14 14 27-30" fill="none" stroke="#166b43" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
