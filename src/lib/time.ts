/** Every clinic works in Sri Lanka time, whatever the server or phone is set to. */
export const TZ = 'Asia/Colombo';
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const stamp = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v).getTime()) && utc(v).toISOString().startsWith(v);
export const today = () => isoDay.format(new Date());
/** The clinic's calendar day of a moment, as 2026-12-09. */
export const dayOf = (d: Date) => isoDay.format(d);
export const addDays = (iso: string, n: number) => new Date(utc(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const weekday = (iso: string) => utc(iso).getUTCDay();
/** Monday of the week. */
export const weekStart = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));
export const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
export const shiftMonth = (iso: string, n: number) => {
  const d = utc(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
export const showDay = (iso: string) => day.format(utc(iso));
export const showRangeOfDays = (from: string, to: string) => (from === to ? showDay(from) : `${showDay(from)} to ${showDay(to)}`);
export const showMonth = (iso: string) => month.format(utc(iso));
export const showTime = (d: Date) => clock.format(d);
export const showStamp = (d: Date) => stamp.format(d);
/** "8:00 pm to 1:00 am next day" when a session runs past midnight. */
export const showRange = (from: Date, to: Date) =>
  `${showTime(from)} to ${showTime(to)}${dayOf(from) === dayOf(new Date(to.getTime() - 1)) ? '' : ' next day'}`;
/** 24-hour HH:MM for time inputs. */
export const timeInput = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
/** "09:30" or "09:30:00" to "9:30 am" */
export const showClock = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
/** A session belongs to today if it is dated today, or started yesterday and is still running past midnight. */
export const sessionToday = (s: { local_date: string; end_at: Date }) =>
  s.local_date === today() || (s.local_date === addDays(today(), -1) && s.end_at > new Date());
/** The clinic day a session finishes on: its own date, or the next day when it runs past midnight. */
export const lastDayOf = (s: { end_at: Date }) => dayOf(new Date(s.end_at.getTime() - 1));
export const minutesBetween = (start: string, end: string) => {
  const of = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return of(end) - of(start);
};
/** Longest session that may run past midnight. */
export const OVERNIGHT_MAX_MINUTES = 12 * 60;
/** An end time at or before the start means the next day, as 8 pm to 1 am. */
export const overnight = (start: string, end: string) => minutesBetween(start, end) <= 0;
/** How long a session lasts, past midnight included; 0 when the times make no sense. */
export const sessionMinutes = (start: string, end: string) => {
  const m = minutesBetween(start, end);
  if (m > 0) return m;
  return m + 1440 <= OVERNIGHT_MAX_MINUTES ? m + 1440 : 0;
};

export function ageText(p: { date_of_birth: string | null; approximate_age_years: number | null; age_recorded_on: string | null }): string | null {
  const now = today();
  const years = (from: string) => Number(now.slice(0, 4)) - Number(from.slice(0, 4)) - (now.slice(5) < from.slice(5) ? 1 : 0);
  if (p.date_of_birth) {
    const y = years(p.date_of_birth);
    if (y >= 2) return `${y} years`;
    const months =
      (Number(now.slice(0, 4)) - Number(p.date_of_birth.slice(0, 4))) * 12 +
      Number(now.slice(5, 7)) -
      Number(p.date_of_birth.slice(5, 7)) -
      (now.slice(8) < p.date_of_birth.slice(8) ? 1 : 0);
    return `${Math.max(0, months)} month${months === 1 ? '' : 's'}`;
  }
  if (p.approximate_age_years === null) return null;
  return `About ${p.approximate_age_years + (p.age_recorded_on ? years(p.age_recorded_on) : 0)} years`;
}
