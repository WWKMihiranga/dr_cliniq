'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Result = { version: number } | { error: string };
export type SaveState = 'saved' | 'saving' | 'waiting' | 'offline' | 'stopped';

/**
 * Saves one at a time, a moment after typing stops. A lost connection keeps trying; a conflict stops,
 * so newer notes are never overwritten. Nothing is kept in the browser.
 */
export function useAutosave<T>(value: T, firstVersion: number, save: (value: T, version: number) => Promise<Result>) {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState('');
  const version = useRef(firstVersion);
  const latest = useRef(value);
  const stored = useRef(JSON.stringify(value));
  const busy = useRef<Promise<void> | null>(null);
  const halted = useRef(false);
  latest.current = value;

  const flush = useCallback((): Promise<void> => {
    if (busy.current) return busy.current.then(() => flush());
    const now = JSON.stringify(latest.current);
    if (halted.current || now === stored.current) return Promise.resolve();
    setState('saving');
    const run = (async () => {
      try {
        const r = await save(latest.current, version.current);
        if ('error' in r) {
          halted.current = true;
          setError(r.error);
          setState('stopped');
        } else {
          version.current = r.version;
          stored.current = now;
          setState(JSON.stringify(latest.current) === now ? 'saved' : 'waiting');
        }
      } catch {
        setState('offline');
      }
    })();
    busy.current = run.finally(() => {
      busy.current = null;
    });
    return busy.current;
  }, [save]);

  const text = JSON.stringify(value);
  useEffect(() => {
    if (halted.current || text === stored.current) return;
    setState((s) => (s === 'saving' ? s : 'waiting'));
    const t = setTimeout(flush, 1200);
    return () => clearTimeout(t);
  }, [text, flush]);

  useEffect(() => {
    if (state !== 'offline') return;
    const t = setTimeout(flush, 5000);
    return () => clearTimeout(t);
  }, [state, flush]);

  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(latest.current) !== stored.current) e.preventDefault();
    };
    const hide = () => document.visibilityState === 'hidden' && flush();
    addEventListener('beforeunload', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('beforeunload', leave);
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [flush]);

  /** Everything stored, with the version to sign. Null when it could not be stored. */
  const settle = useCallback(async (): Promise<number | null> => {
    await flush();
    return JSON.stringify(latest.current) === stored.current ? version.current : null;
  }, [flush]);
  /** Signing takes over, so leaving no longer warns. */
  const release = useCallback(() => {
    halted.current = true;
    stored.current = JSON.stringify(latest.current);
  }, []);
  const resume = useCallback(() => {
    halted.current = false;
  }, []);
  return { state, error, settle, release, resume };
}

export const SAVE_TEXT: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving',
  waiting: 'Not saved yet',
  offline: 'No connection. Trying again.',
  stopped: 'Not saved',
};
