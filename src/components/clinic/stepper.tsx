import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

export function Stepper({ label, prev, next, now, unit }: { label: string; prev: string; next: string; now?: string; unit: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <Link href={prev} aria-label={`Previous ${unit}`} className="btn btn-plain px-3" scroll={false}>
        <ChevronLeft className="size-5" aria-hidden />
      </Link>
      <Link href={next} aria-label={`Next ${unit}`} className="btn btn-plain px-3" scroll={false}>
        <ChevronRight className="size-5" aria-hidden />
      </Link>
      <p className="ms-2 font-semibold">{label}</p>
      {now ? (
        <Link href={now} className="textlink ms-auto min-h-11 content-center" scroll={false}>
          {unit === 'day' ? 'Today' : `This ${unit}`}
        </Link>
      ) : null}
    </div>
  );
}
