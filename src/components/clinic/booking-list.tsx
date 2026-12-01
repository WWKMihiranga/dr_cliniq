import Link from 'next/link';
import { Status } from '@/components/ui/status';
import { bookingStatus } from '@/lib/labels';
import { showDay, showTime } from '@/lib/time';
import type { BookingStatus, QueueState } from '@/server/db/clinic-types';

type Row = {
  id: string;
  queue_number: number;
  status: BookingStatus;
  state: QueueState | null;
  full_name: string;
  patient_number: string;
  local_date: string;
  start_at: Date;
  display_name: string;
};

export function BookingList({ rows, show }: { rows: Row[]; show: 'patient' | 'day' | 'both' | 'session' }) {
  return (
    <ul className="panel rows">
      {rows.map((b) => {
        const [tone, text] = bookingStatus(b);
        return (
          <li key={b.id}>
            <Link
              href={`/clinic/bookings/${b.id}`}
              className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[3.5rem_minmax(0,1fr)_8.5rem]"
            >
              <span className={`num text-lg font-bold ${b.status === 'CONFIRMED' ? '' : 'text-mute line-through'}`}>
                {String(b.queue_number).padStart(3, '0')}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{show === 'session' ? `${showDay(b.local_date)}, ${showTime(b.start_at)}` : b.full_name}</span>
                <span className="block text-sm text-mute">
                  {show === 'patient'
                    ? b.patient_number
                    : show === 'day'
                      ? `${showTime(b.start_at)}, ${b.display_name}`
                      : show === 'session'
                        ? b.display_name
                        : `${b.display_name}, ${showDay(b.local_date)}, ${showTime(b.start_at)}`}
                </span>
              </span>
              <span className="col-start-2 sm:col-start-3">
                <Status tone={tone}>{text}</Status>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
