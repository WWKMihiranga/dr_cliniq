import { Suspense } from 'react';
import { Guide, GuideButton, type ListItem, type Portal } from '@/components/guide/guide';
import { Mark, Wordmark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';
import type { GuideScope } from '@/lib/guide/types';
import { BottomBar, type NavItem, Rail } from './nav';
import { NavProgress } from './nav-progress';
import { SignOut } from './sign-out';

type Props = {
  items: NavItem[];
  place: string;
  person: string;
  job: string;
  signOut: () => Promise<void>;
  guide: { portal: Portal; scope: GuideScope; list: ListItem[]; welcomed: boolean; done: string[] };
  children: React.ReactNode;
};

export function Shell({ items, place, person, job, signOut, guide, children }: Props) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-30 focus:bg-base-100 focus:p-3">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col bg-rail text-white md:flex">
        <div className="side-head flex flex-none items-center gap-3 px-7 pt-6 pb-4 [--mark-line:#0b6a8f]">
          <Mark className="size-9 text-white" />
          <Wordmark className="text-lg font-bold" />
        </div>
        <Rail items={items} />
        <div className="side-foot mx-4 flex flex-none items-center gap-1 border-t border-white/15 py-4">
          <div className="min-w-0 flex-1 px-3">
            <p className="truncate font-semibold">{person}</p>
            <p className="truncate text-sm text-white/85">{job}</p>
          </div>
          <div className="flex-none [&>button]:hover:bg-white/12">
            <SignOut action={signOut} compact />
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 border-b border-base-300 bg-base-200">
          {/* Same width and edges as the page below, so the clinic name and the page title line up. */}
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-gutter">
            <p className="truncate font-semibold" data-tour="place">
              {place}
            </p>
            <div className="-me-3 flex items-center">
              <GuideButton />
              <div data-tour="theme">
                <ThemeToggle />
              </div>
              <div className="md:hidden">
                <SignOut action={signOut} compact />
              </div>
            </div>
          </div>
          <Suspense fallback={null}>
            <NavProgress />
          </Suspense>
        </header>
        <main id="content" className="mx-auto max-w-6xl px-gutter pt-6 pb-28 md:pt-8 md:pb-12">
          {children}
        </main>
      </div>
      <BottomBar items={items} />
      <Guide {...guide} />
    </div>
  );
}
