import type { Metadata } from 'next';
import { LiveRefresh } from '@/components/live-refresh';
import { showDay, showRange, showTime } from '@/lib/time';
import { allow, clientIp } from '@/server/auth/rate-limit';
import { type Tracking, track } from '@/server/queue/queue';

export const metadata: Metadata = { title: 'Your number', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

const label = (n: number) => String(n).padStart(3, '0');

function say(t: Tracking): [string, string | null] {
  if (t.session === 'CANCELLED') return ['This session is cancelled', 'Please contact the clinic.'];
  if (t.state === 'COMPLETED') return ['Your visit is complete', null];
  if (t.state === 'NO_SHOW' || t.session === 'CLOSED') return ['This session has ended', 'Please contact the clinic to book again.'];
  if (t.state === 'CALLED') return ['Please go in now', null];
  if (t.state === 'IN_SERVICE') return ['You are with the doctor', null];
  if (t.state === 'HELD') return ['Your turn is on hold', 'Please speak to reception.'];
  if (t.state === 'SKIPPED') return ['You were called', 'Please speak to reception to get back in line.'];
  const late =
    t.session === 'PAUSED'
      ? 'The doctor is on a short break.'
      : t.session === 'DELAYED'
        ? 'The doctor is running late.'
        : t.session === 'SCHEDULED'
          ? 'The session has not started yet.'
          : null;
  if (t.state === 'RESERVED') return ['Tell reception when you arrive', late];
  return [t.ahead === 0 ? 'You are next' : `${t.ahead} ${t.ahead === 1 ? 'person' : 'people'} before you`, late];
}

export default async function Page({ params }: PageProps<'/track/[token]'>) {
  const ip = await clientIp();
  const { token } = await params;
  const t = (await allow('track', ip, ip === 'direct' ? 6000 : 240, 60)) ? await track(token) : null;
  if (!t) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-2 px-5 text-center">
        <h1>This link has ended</h1>
        <p className="text-mute">The booking may be over, moved or cancelled. Please contact the clinic.</p>
      </main>
    );
  }
  const [title, note] = say(t);
  const over = t.state === 'COMPLETED' || t.state === 'NO_SHOW' || t.session === 'CLOSED' || t.session === 'CANCELLED';
  return (
    <main className="mx-auto max-w-sm px-5 py-8">
      {over ? null : <LiveRefresh url={`/api/live/track/${token}`} />}
      <header className="mb-6 text-center">
        <h1 className="text-xl">{t.clinicName}</h1>
        <p className="text-mute">{t.doctor}</p>
        <p className="text-mute">
          {showDay(t.date)}, {showRange(t.startAt, t.endAt)}
        </p>
      </header>
      <section className="panel p-7 text-center" aria-live="polite">
        <p className="text-mute">Your number</p>
        <p className="num text-8xl leading-none font-bold tracking-tight">{label(t.number)}</p>
        <p className={`mt-5 text-xl font-bold ${t.state === 'CALLED' ? 'rounded-lg bg-accent px-3 py-2 text-accent-content' : ''}`}>{title}</p>
        {note ? <p className="mt-1 text-mute">{note}</p> : null}
      </section>
      {over ? null : (
        <dl className="panel rows mt-4">
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <dt className="text-mute">Now serving</dt>
            <dd className="num text-2xl font-bold">{t.serving ? label(t.serving) : 'None'}</dd>
          </div>
          {t.wait ? (
            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <dt className="text-mute">About</dt>
              <dd className="num font-semibold">
                {t.wait[0]} to {t.wait[1]} minutes
              </dd>
            </div>
          ) : null}
        </dl>
      )}
      <p className="mt-5 text-center text-sm text-mute">This page updates by itself. Times are a guess and can change. Checked at {showTime(new Date())}.</p>
      <p className="mt-2 text-center text-sm text-mute">
        <a href="/privacy#patients" className="inline-block py-2 underline">
          Privacy
        </a>
      </p>
    </main>
  );
}
