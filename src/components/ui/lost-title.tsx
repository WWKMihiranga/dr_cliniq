'use client';
import { useEffect, useRef } from 'react';

/**
 * Only the root not-found may export metadata, so a "not found" inside a portal names its own tab.
 * The browser uses the first <title> in the head. After an in-app move the page's own title arrives later and comes first,
 * so while this is on screen its own title is kept first. Nobody else's title is changed, and React removes this one on leaving.
 */
export function LostTitle({ text }: { text: string }) {
  const own = useRef<HTMLTitleElement>(null);
  useEffect(() => {
    const keepFirst = () => {
      const el = own.current;
      if (!el?.isConnected || el.parentNode !== document.head) return;
      const first = document.head.querySelector('title');
      if (first !== el) document.head.insertBefore(el, first);
    };
    keepFirst();
    const watch = new MutationObserver(keepFirst);
    watch.observe(document.head, { childList: true });
    return () => watch.disconnect();
  }, []);
  return <title ref={own}>{text}</title>;
}
