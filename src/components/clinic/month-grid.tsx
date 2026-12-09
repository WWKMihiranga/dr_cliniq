import Link from 'next/link';
import { addDays, monthStart, showDay, showTime, today, weekStart } from '@/lib/time';

type Row = { id: string; local_date: string; start_at: Date; display_name: string };

/** Six weeks from the Monday before the 1st, so every month has the same shape. */
export const monthFrom = (day: string) => weekStart(monthStart(day));

/** A month at a glance. Each day opens that day's week. On a phone a day shows how many; wider, the first two by name or time. */
export function MonthGrid({ day, rows, hrefFor, show }: { day: string; rows: Row[]; hrefFor: (day: string) => string; show: 'doctor' | 'time' }) {
  const from = monthFrom(day);
  return (
    <div className="panel overflow-hidden">
      <div className="grid grid-cols-7 border-b border-base-300 text-center text-sm text-mute" aria-hidden>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
          <span key={w} className="py-2">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
          const mine = rows.filter((r) => r.local_date === d);
          const other = monthStart(d) !== monthStart(day);
          return (
            <Link
              key={d}
              href={hrefFor(d)}
              aria-label={`${showDay(d)}, ${mine.length} session${mine.length === 1 ? '' : 's'}`}
              className={`min-h-17 border-e border-b border-base-300 p-1.5 hover:bg-base-200 sm:min-h-26 sm:p-2 [&:nth-child(7n)]:border-e-0 [&:nth-child(n+36)]:border-b-0 ${other ? 'bg-base-200 text-mute' : ''}`}
            >
              <span className={`num grid size-7 place-items-center rounded-full text-sm ${d === today() ? 'bg-primary font-bold text-primary-content' : ''}`}>
                {Number(d.slice(8))}
              </span>
              {mine.length ? <span className="mt-1 block text-center text-sm font-bold sm:hidden">{mine.length}</span> : null}
              <span className="mt-1 hidden gap-0.5 text-[0.8125rem] leading-snug sm:grid">
                {mine.slice(0, 2).map((m) => (
                  <span key={m.id} className="num truncate">
                    {show === 'time' ? showTime(m.start_at) : m.display_name}
                  </span>
                ))}
                {mine.length > 2 ? <span className="text-mute">{mine.length - 2} more</span> : null}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
