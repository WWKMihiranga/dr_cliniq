import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bars, Columns } from '@/components/billing/charts';
import { Figures } from '@/components/billing/lists';
import { ReportTabs } from '@/components/billing/report-tabs';
import { FilterDays, FilterSelect, Filters } from '@/components/ui/filters';
import { one, PageHead } from '@/components/ui/page';
import { dbCents, plain, rupees } from '@/lib/money';
import { monthStart, showDay, showMonth, showRangeOfDays, showTime, weekStart } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { PERIODS, periodOf, readOverview } from '@/server/billing/overview';
import { listDoctors } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Reports' };
const PATH = '/clinic/reports';
const short = (iso: string) =>
  showDay(iso)
    .replace(/^\w+,? /, '')
    .replace(/ \d{4}$/, '');
const compact = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 10_000 ? `${n / 1000}K` : n.toLocaleString('en'));
const versus = (n: number | null, what: string) =>
  n === null ? undefined : n === 0 ? `Same as ${what}` : `${n > 0 ? 'Up' : 'Down'} ${Math.abs(n)}% on ${what}`;

/** Days while they fit, then weeks, then months. */
function grouped<T extends { d: string }>(days: T[]) {
  const of = days.length <= 31 ? (d: string) => d : days.length <= 182 ? weekStart : monthStart;
  const name = days.length <= 31 ? short : days.length <= 182 ? short : (d: string) => showMonth(d).slice(0, 3);
  const keys = [...new Set(days.map((x) => of(x.d)))];
  return keys.map((k) => ({ key: k, label: name(k), rows: days.filter((x) => of(x.d) === k) }));
}

export default async function Page({ searchParams }: PageProps<'/clinic/reports'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  if (user.role === 'CASHIER') redirect(`${PATH}/money`);
  const query = await searchParams;
  const { period, from, to } = periodOf(one(query.period), one(query.from), one(query.to));
  const doctorId = uuid.safeParse(one(query.doctor)).data;
  const sessionId = uuid.safeParse(one(query.session)).data;
  const [o, doctors] = await Promise.all([readOverview(user, { from, to, doctorId, sessionId }), listDoctors(user)]);
  const was = period === 'today' ? 'yesterday' : from === to ? 'the day before' : 'the days before';
  const groups = grouped(o.days);
  return (
    <>
      <PageHead title="Reports" sub={showRangeOfDays(from, to)} />
      <ReportTabs role={user.role} at="overview" />
      <Filters tour="report-days" action={PATH}>
        <FilterSelect name="period" label="When" value={period} options={Object.entries(PERIODS).map(([value, label]) => ({ value, label }))} />
        {period === 'custom' ? <FilterDays from={from} to={to} /> : null}
        <FilterSelect
          name="doctor"
          label="Doctor"
          value={doctorId}
          options={[{ value: '', label: 'All doctors' }, ...doctors.map((d) => ({ value: d.id, label: d.display_name }))]}
        />
        {from === to && o.sessions.length > 1 ? (
          <FilterSelect
            name="session"
            label="Session"
            value={sessionId}
            options={[{ value: '', label: 'All sessions' }, ...o.sessions.map((s) => ({ value: s.id, label: `${showTime(s.start_at)}, ${s.display_name}` }))]}
          />
        ) : null}
      </Filters>
      <h2 className="mb-3">Patients</h2>
      <Figures
        items={[
          { label: 'Booked', value: String(o.people.booked), sub: versus(o.change.booked, was) },
          { label: 'Seen', value: String(o.people.seen), sub: versus(o.change.seen, was) },
          {
            label: 'Waiting now',
            value: String(o.people.waiting + o.people.with_doctor),
            sub: o.people.with_doctor ? `${o.people.with_doctor} with a doctor` : undefined,
          },
          { label: 'Did not come', value: String(o.people.missed) },
          { label: 'Cancelled', value: String(o.people.cancelled) },
          { label: 'New patients', value: String(o.people.fresh), sub: `${o.people.patients - o.people.fresh} came before` },
          {
            label: 'Places filled',
            value: o.full === null ? 'No sessions' : `${o.full}%`,
            sub: o.full === null ? undefined : `${o.people.booked} of ${o.places}`,
          },
          { label: 'Usual wait', value: o.people.wait === null ? 'Not known' : `${Math.round(o.people.wait)} min` },
        ]}
      />
      <h2 className="mb-3">Money</h2>
      <Figures
        items={[
          { label: 'Taken', value: rupees(o.money.taken), sub: versus(o.change.taken, was) },
          { label: 'Billed', value: rupees(o.money.billed), sub: versus(o.change.billed, was) },
          { label: 'Left to pay', value: rupees(o.money.owed) },
          { label: 'Given back', value: rupees(o.money.refunds) },
          { label: 'Cash', value: rupees(o.money.cash) },
          { label: 'Card', value: rupees(o.money.card) },
          { label: 'Bank transfer', value: rupees(o.money.bank) },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {o.days.length > 1 ? (
          <>
            <Columns
              title="Money taken"
              format={compact}
              points={groups.map((g) => {
                const c = g.rows.reduce((n, r) => n + dbCents(r.taken), 0n);
                return { key: g.key, label: g.label, value: Number(plain(c)), text: rupees(c) };
              })}
            />
            <Columns
              title="Patients seen"
              format={compact}
              points={groups.map((g) => {
                const seen = g.rows.reduce((n, r) => n + r.seen, 0);
                const booked = g.rows.reduce((n, r) => n + r.booked, 0);
                return { key: g.key, label: g.label, value: seen, text: `${seen} of ${booked} booked` };
              })}
            />
          </>
        ) : null}
        <Columns
          title="When patients arrive"
          format={compact}
          points={o.hours.map((h) => ({ key: String(h.h), label: `${h.h % 12 || 12} ${h.h < 12 ? 'am' : 'pm'}`, value: h.n, text: String(h.n) }))}
        />
        <Bars
          title="Doctors"
          sub="Patients seen"
          points={o.doctors.map((d) => ({
            key: d.id,
            label: d.name,
            value: d.seen,
            text: String(d.seen),
            sub: `${d.booked} booked in ${d.sessions} session${d.sessions === 1 ? '' : 's'}`,
          }))}
        />
      </div>
      {o.sessions.length ? (
        <section className="mt-section">
          <h2 className="mb-3">Sessions</h2>
          <ul className="panel rows">
            {o.sessions.slice(-8).map((s) => (
              <li key={s.id}>
                <Link href={`/clinic/sessions/${s.id}`} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5 hover:bg-base-200">
                  <span className="font-semibold">{s.display_name}</span>
                  <span className="text-mute">
                    {from === to ? '' : `${showDay(s.local_date)}, `}
                    {showTime(s.start_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
