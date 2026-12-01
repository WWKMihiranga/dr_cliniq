import { brand } from '@/config/brand';

export function Mark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="10" fill="currentColor" />
      <path d="M7 22h6l4 9 8-22 4 13h4" fill="none" stroke="var(--mark-line, #fff)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark className="size-9 text-rail" />
      <span className="text-lg font-bold tracking-tight">{brand.name}</span>
    </span>
  );
}
