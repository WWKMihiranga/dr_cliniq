'use client';
import { Moon, Sun } from 'lucide-react';
import { ThemeProvider as Provider, useTheme } from 'next-themes';

/**
 * The theme's early script runs from the server's HTML. A copy the browser draws later (a "not found" inside a portal
 * redraws the layout) could not run anyway, so it is marked as plain text and React does not warn about it.
 */
const scriptProps = { type: typeof window === 'undefined' ? undefined : 'text/plain' };

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <Provider attribute="data-theme" defaultTheme="system" enableSystem storageKey="kq-theme" disableTransitionOnChange scriptProps={scriptProps}>
      {children}
    </Provider>
  );
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      aria-label="Switch between light and dark"
      className={`tilt grid size-11 cursor-pointer place-items-center rounded-lg ${className}`}
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      <Sun className="hidden size-5 dark:block" aria-hidden />
      <Moon className="size-5 dark:hidden" aria-hidden />
    </button>
  );
}
