import { brand } from '@/config/brand';

/** A stethoscope whose tubing makes the "q" of the name: ear pieces at the top, the chest piece as its tail. One line, so the opening can draw it. */
export const MARK_PATH = 'M13 9v7a6 6 0 0 0 12 0V9M19 22v2.5a4.5 4.5 0 0 0 4.5 4.5h1M31 29a3 3 0 1 1-6 0a3 3 0 1 1 6 0';

export function Mark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="10" fill="currentColor" />
      <path d={MARK_PATH} fill="none" stroke="var(--mark-line, #fff)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "Dr" a step lighter than "Cliniq", so the name reads as one word with a title, not two equal words. */
export function Wordmark({ className = '' }: { className?: string }) {
  const [first, ...rest] = brand.name.split(' ');
  return (
    <span className={className}>
      {rest.length ? (
        <>
          <span className="font-medium">{first}</span> {rest.join(' ')}
        </>
      ) : (
        brand.name
      )}
    </span>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark className="size-9 text-rail" />
      <Wordmark className="text-lg font-bold tracking-tight" />
    </span>
  );
}
