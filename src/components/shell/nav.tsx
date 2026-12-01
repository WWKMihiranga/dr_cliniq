'use client';
import { Building2, House, ListChecks, UserRound, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONS = { home: House, staff: UsersRound, account: UserRound, clinics: Building2, lists: ListChecks };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean };

function useActive(item: NavItem) {
  const path = usePathname();
  return item.exact ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);
}

function Item({ item, bar }: { item: NavItem; bar?: boolean }) {
  const active = useActive(item);
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={
        bar
          ? `grid min-h-14 flex-1 justify-items-center content-center gap-0.5 text-[0.8125rem] ${active ? 'font-bold' : 'text-mute'}`
          : 'ms-3 flex min-h-12 items-center gap-3 ps-4 font-medium'
      }
    >
      <Icon className={bar ? 'size-6' : 'size-5'} strokeWidth={active ? 2.4 : 1.9} aria-hidden />
      {item.label}
    </Link>
  );
}

export function Rail({ items }: { items: NavItem[] }) {
  return (
    <nav className="rail grid gap-1" aria-label="Main">
      {items.map((i) => (
        <Item key={i.href} item={i} />
      ))}
    </nav>
  );
}

export function BottomBar({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-base-300 bg-base-100 pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((i) => (
        <Item key={i.href} item={i} bar />
      ))}
    </nav>
  );
}
