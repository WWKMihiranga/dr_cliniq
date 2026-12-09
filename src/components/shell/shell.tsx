import { LogOut } from 'lucide-react';
import { Mark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';
import { brand } from '@/config/brand';
import { BottomBar, type NavItem, Rail } from './nav';

type Props = { items: NavItem[]; place: string; person: string; job: string; signOut: () => Promise<void>; children: React.ReactNode };

export function Shell({ items, place, person, job, signOut, children }: Props) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-30 focus:bg-base-100 focus:p-3">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col bg-rail py-6 text-white md:flex">
        <div className="flex items-center gap-3 px-7 pb-4 [--mark-line:#0b6a8f]">
          <Mark className="size-9 text-white" />
          <span className="text-lg font-bold">{brand.name}</span>
        </div>
        <Rail items={items} />
        <div className="mx-4 mt-auto flex-none border-t border-white/15 px-3 pt-4">
          <p className="truncate font-semibold">{person}</p>
          <p className="text-sm text-white/85">{job}</p>
          <form action={signOut} className="mt-2">
            <button
              type="submit"
              className="nudge -ms-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 font-semibold hover:bg-white/12"
            >
              Sign out <LogOut className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 border-b border-base-300 bg-base-200">
          {/* Same width and edges as the page below, so the clinic name and the page title line up. */}
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-gutter">
            <p className="truncate font-semibold">{place}</p>
            <div className="-me-3 flex items-center">
              <ThemeToggle />
              <form action={signOut} className="md:hidden">
                <button type="submit" aria-label="Sign out" className="nudge grid size-11 cursor-pointer place-items-center rounded-lg">
                  <LogOut className="size-5" aria-hidden />
                </button>
              </form>
            </div>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-6xl px-gutter pt-6 pb-28 md:pt-8 md:pb-12">
          {children}
        </main>
      </div>
      <BottomBar items={items} />
    </div>
  );
}
