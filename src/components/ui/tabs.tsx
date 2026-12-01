import Link from 'next/link';

export function Tabs({ items, label }: { items: { href: string; text: string; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-5 flex gap-6 overflow-x-auto border-b border-base-300">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? 'page' : undefined}
          className={`-mb-px min-h-11 content-center border-b-3 whitespace-nowrap ${i.active ? 'border-primary font-bold' : 'border-transparent text-mute hover:text-base-content'}`}
        >
          {i.text}
        </Link>
      ))}
    </nav>
  );
}
