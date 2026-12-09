import Link from 'next/link';
import { FilterDays, FilterSelect, Filters } from '@/components/ui/filters';
import { Empty } from '@/components/ui/page';
import { showDay, showRange, today } from '@/lib/time';
import type { SessionRow } from '@/server/clinic/sessions';

type Props = {
  rows: SessionRow[];
  doctors: { id: string; display_name: string }[];
  action: string;
  hidden: Record<string, string | undefined>;
  doctorId?: string;
  from: string;
  to?: string;
  hrefFor: (id: string) => string;
};

export function SessionPicker({ rows, doctors, action, hidden, doctorId, from, to, hrefFor }: Props) {
  const days = [...new Set(rows.map((r) => r.local_date))];
  return (
    <>
      <Filters action={action} hidden={hidden}>
        <FilterSelect
          name="doctor"
          label="Doctor"
          value={doctorId}
          options={[{ value: '', label: 'Any doctor' }, ...doctors.map((d) => ({ value: d.id, label: d.display_name }))]}
        />
        <FilterDays from={from} to={to ?? ''} />
      </Filters>
      {days.length ? (
        <div className="grid gap-6">
          {days.map((d) => (
            <section key={d}>
              <h3 className="mb-2 font-semibold">{d === today() ? `Today, ${showDay(d)}` : showDay(d)}</h3>
              <ul className="panel rows">
                {rows
                  .filter((r) => r.local_date === d)
                  .map((r) => {
                    const left = r.capacity - r.booked;
                    const body = (
                      <>
                        <span className="min-w-0">
                          <span className="block font-semibold">{r.display_name}</span>
                          <span className="text-mute">{showRange(r.start_at, r.end_at)}</span>
                        </span>
                        <span className={`num text-end ${left ? 'font-semibold' : 'text-mute'}`}>{left ? `${left} left` : 'Full'}</span>
                      </>
                    );
                    const look = 'grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3';
                    return (
                      <li key={r.id}>
                        {left ? (
                          <Link href={hrefFor(r.id)} scroll={false} className={`${look} hover:bg-base-200`}>
                            {body}
                          </Link>
                        ) : (
                          <div className={look}>{body}</div>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Empty>No sessions on these days. Try another doctor or other dates.</Empty>
      )}
    </>
  );
}
