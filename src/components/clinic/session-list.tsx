import Link from 'next/link';
import { Status } from '@/components/ui/status';
import { SESSION } from '@/lib/labels';
import { showDay, showRange, today } from '@/lib/time';

export type Row = {
  id: string;
  local_date: string;
  start_at: Date;
  end_at: Date;
  capacity: number;
  status: keyof typeof SESSION;
  display_name: string;
  booked: number;
};

export function SessionLine({ s, href, hideDoctor }: { s: Row; href?: string; hideDoctor?: boolean }) {
  const body = (
    <>
      <span className="min-w-0">
        <span className="block font-semibold">{showRange(s.start_at, s.end_at)}</span>
        {hideDoctor ? null : <span className="text-mute">{s.display_name}</span>}
      </span>
      <span className="num justify-self-end sm:justify-self-start">
        {s.booked} of {s.capacity} booked
      </span>
      <Status tone={SESSION[s.status][0]}>{SESSION[s.status][1]}</Status>
    </>
  );
  const look = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_9rem_8rem]';
  return href ? (
    <Link href={href} className={`${look} hover:bg-base-200`}>
      {body}
    </Link>
  ) : (
    <div className={look}>{body}</div>
  );
}

/** Sessions under their day. Works the same on a phone and a desk. */
export function SessionDays({ rows, hrefFor, hideDoctor }: { rows: Row[]; hrefFor?: (id: string) => string; hideDoctor?: boolean }) {
  const days = [...new Set(rows.map((r) => r.local_date))];
  return (
    <div className="grid gap-section">
      {days.map((d) => (
        <section key={d}>
          <h2 className="mb-3">{d === today() ? `Today, ${showDay(d)}` : showDay(d)}</h2>
          <ul className="panel rows">
            {rows
              .filter((r) => r.local_date === d)
              .map((r) => (
                <li key={r.id}>
                  <SessionLine s={r} href={hrefFor?.(r.id)} hideDoctor={hideDoctor} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
