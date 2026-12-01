const TONE = { good: 'bg-success', wait: 'bg-accent', bad: 'bg-error', off: 'bg-edge' } as const;

/** A dot plus a word. Never colour alone. */
export function Status({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap">
      <span className={`size-2.5 rounded-full ${TONE[tone]}`} aria-hidden />
      {children}
    </span>
  );
}
