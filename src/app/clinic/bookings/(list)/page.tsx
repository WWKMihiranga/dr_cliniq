import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookingList } from '@/components/clinic/booking-list';
import { Stepper } from '@/components/clinic/stepper';
import { DoctorFilter, FilterDays, FilterSelect, Filters, MoreFilters, SearchInput } from '@/components/ui/filters';
import { Empty, link, one, PageHead, Pager } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { BOOKING, SOURCE } from '@/lib/labels';
import { addDays, isDate, showDay, showTime, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listBookings, PAGE } from '@/server/clinic/bookings';
import { listDoctors } from '@/server/clinic/doctors';
import { listSessions } from '@/server/clinic/sessions';
import type { BookingSource, BookingStatus } from '@/server/db/clinic-types';

export const metadata: Metadata = { title: 'Bookings' };
const PATH = '/clinic/bookings';

export default async function Page({ searchParams }: PageProps<'/clinic/bookings'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const query = await searchParams;
  const when = one(query.when) === 'all' ? 'all' : 'day';
  const asked = one(query.d);
  const day = isDate(asked) ? asked : today();
  const q = one(query.q);
  const doctorId = uuid.safeParse(one(query.doctor)).data;
  const sessionId = when === 'day' ? uuid.safeParse(one(query.session)).data : undefined;
  const s = one(query.status);
  const status = s === 'ALL' ? undefined : s && s in BOOKING ? (s as BookingStatus) : 'CONFIRMED';
  // All days can be narrowed to a stretch of days.
  const since = one(query.from);
  const until = one(query.to);
  const from = when === 'all' && isDate(since) ? since : undefined;
  const to = when === 'all' && isDate(until) && (!from || until >= from) ? until : undefined;
  const src = one(query.source);
  const source = src && src in SOURCE ? (src as BookingSource) : undefined;
  const [{ items, total, page }, doctors, sessions] = await Promise.all([
    listBookings(user, {
      from: when === 'day' ? day : from,
      to: when === 'day' ? day : to,
      doctorId,
      sessionId,
      status,
      source,
      q,
      page: Number(one(query.page)) || 1,
    }),
    listDoctors(user),
    when === 'day' ? listSessions(user, day === today() ? { today: true, doctorId } : { from: day, to: day, doctorId }) : [],
  ]);
  const keep = { q, doctor: doctorId, status: s, source, when: when === 'all' ? 'all' : undefined, from, to };
  return (
    <>
      <PageHead title="Bookings">
        <Link href="/clinic/bookings/new" className="btn btn-primary" data-tour="new-booking">
          <Plus className="size-4" aria-hidden /> New booking
        </Link>
      </PageHead>
      <Tabs
        label="Bookings"
        items={[
          { href: PATH, text: 'By day', active: when === 'day' },
          { href: link(PATH, { when: 'all' }), text: 'All days', active: when === 'all' },
        ]}
      />
      {when === 'day' ? (
        <Stepper
          unit="day"
          label={day === today() ? `Today, ${showDay(day)}` : showDay(day)}
          prev={link(PATH, { ...keep, d: addDays(day, -1) })}
          next={link(PATH, { ...keep, d: addDays(day, 1) })}
          now={day === today() ? undefined : link(PATH, keep)}
        />
      ) : null}
      <Filters tour="bookings-filters" action={PATH} hidden={{ when: keep.when, d: when === 'day' ? day : undefined }}>
        {/* Desks are usually asked for a doctor first, then a number. */}
        <DoctorFilter doctors={doctors} value={doctorId} />
        <SearchInput label="Patient or booking number" value={q} />
        <span className="hidden sm:block sm:basis-full" aria-hidden />
        <MoreFilters active={Boolean(sessionId || s || source || from || to)}>
          {when === 'all' ? <FilterDays from={from ?? ''} to={to ?? ''} /> : null}
          {sessions.length > 1 ? (
            <FilterSelect
              name="session"
              label="Session"
              value={sessionId}
              options={[{ value: '', label: 'All sessions' }, ...sessions.map((x) => ({ value: x.id, label: `${showTime(x.start_at)}, ${x.display_name}` }))]}
            />
          ) : null}
          <FilterSelect
            name="status"
            label="Status"
            value={s ?? 'CONFIRMED'}
            options={[
              { value: 'CONFIRMED', label: 'Booked' },
              { value: 'CANCELLED', label: 'Cancelled' },
              { value: 'RESCHEDULED', label: 'Moved' },
              { value: 'ALL', label: 'Everything' },
            ]}
          />
          <FilterSelect
            name="source"
            label="How booked"
            value={source}
            options={[{ value: '', label: 'Phone and walk in' }, ...Object.entries(SOURCE).map(([value, label]) => ({ value, label }))]}
          />
        </MoreFilters>
      </Filters>
      <div data-tour="bookings-list">
        {items.length ? <BookingList rows={items} show={when === 'day' ? 'day' : 'both'} /> : <Empty>No bookings here.</Empty>}
      </div>
      <Pager path={PATH} query={{ ...keep, d: when === 'day' ? day : undefined, session: sessionId }} page={page} total={total} size={PAGE} />
    </>
  );
}
