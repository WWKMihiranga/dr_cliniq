import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { seePatient } from '@/app/clinic/clinical-actions';
import { arrived, endQueue, nextPatient, queueStep, sessionStep } from '@/app/clinic/queue-actions';
import { LateDialog } from '@/components/clinic/late-dialog';
import { RowMenu } from '@/components/clinic/queue-row-menu';
import { LiveRefresh } from '@/components/live-refresh';
import { Act } from '@/components/ui/act';
import { Confirm } from '@/components/ui/confirm';
import { Empty, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { QUEUE, SESSION } from '@/lib/labels';
import { showRange, showTime, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { getSession } from '@/server/clinic/sessions';
import { board } from '@/server/queue/queue';

export const metadata: Metadata = { title: 'Queue' };
const label = (n: number) => String(n).padStart(3, '0');

export default async function Page({ params }: PageProps<'/clinic/sessions/[id]/queue'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST', 'DOCTOR');
  const id = uuid.safeParse((await params).id);
  const s = id.success ? await getSession(user, id.data) : undefined;
  if (!s) notFound();
  const isDoctor = user.role === 'DOCTOR';
  if (isDoctor && (await ownDoctor(user))?.id !== s.doctor_id) redirect('/clinic');
  if (s.status === 'CANCELLED' || (s.status === 'SCHEDULED' && s.local_date !== today())) redirect(isDoctor ? '/clinic/calendar' : `/clinic/sessions/${s.id}`);
  const q = await board(user.schema, s.id);
  const over = s.status === 'CLOSED';
  const open = s.status === 'OPEN';
  const unseen = q.waiting.length + q.expected.length + q.aside.length;

  const row = (e: (typeof q.waiting)[number], sub: string, action: React.ReactNode) => (
    <li key={e.id} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-5">
      <span className="num text-lg font-bold">{label(e.queue_number)}</span>
      <span className="min-w-0">
        <Link href={isDoctor ? `/clinic/patients/${e.patient_id}` : `/clinic/bookings/${e.appointment_id}`} className="block font-semibold hover:underline">
          {e.full_name}
        </Link>
        <span className="text-sm text-mute">{sub}</span>
      </span>
      {action}
    </li>
  );

  return (
    <>
      {over ? null : <LiveRefresh url={`/api/live/session/${s.id}`} />}
      <PageHead title={s.display_name} sub={`${showRange(s.start_at, s.end_at)}, ${q.seen} of ${q.total} seen`} back={{ href: '/clinic', label: 'Home' }}>
        <span className="flex min-h-11 items-center">
          <Status tone={SESSION[s.status][0]}>{SESSION[s.status][1]}</Status>
        </span>
        {/* At the top, so a walk-in can be booked without scrolling past the whole queue. */}
        {over || isDoctor ? null : (
          <Link href={`/clinic/bookings/new?session=${s.id}`} className="btn btn-plain" data-tour="queue-book">
            <Plus className="size-4" aria-hidden /> Book a patient
          </Link>
        )}
      </PageHead>

      {over ? null : (
        <section
          data-tour="queue-now"
          className="mb-section grid items-center gap-x-8 gap-y-5 rounded-xl bg-rail p-6 text-white sm:grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_auto]"
          aria-live="polite"
        >
          <p className="num text-7xl leading-none font-bold tracking-tight sm:text-8xl">{q.now ? label(q.now.queue_number) : '–'}</p>
          <div className="min-w-0">
            <p data-testid="now-name" className="text-xl font-bold break-words">
              {q.now ? q.now.full_name : open ? 'Nobody called' : SESSION[s.status][1]}
            </p>
            <p>{q.now ? QUEUE[q.now.state][1] : `${q.waiting.length} waiting`}</p>
          </div>
          <div className="grid gap-3 text-base-content sm:col-span-2 lg:col-span-1 lg:min-w-56" data-tour="queue-actions">
            {!open && !q.now ? (
              <Act action={sessionStep} hidden={{ id: s.id, move: 'open' }} className="btn w-full border-0 bg-accent text-accent-content">
                {s.status === 'PAUSED' ? 'Continue' : 'Start now'}
              </Act>
            ) : null}
            {open && !q.now ? (
              <Act action={nextPatient} hidden={{ id: s.id }} className="btn w-full border-0 bg-accent text-accent-content">
                Call next
              </Act>
            ) : null}
            {isDoctor && q.now ? (
              <Act action={seePatient} hidden={{ id: q.now.appointment_id }} className="btn w-full border-0 bg-accent text-accent-content">
                {q.now.state === 'CALLED' ? 'See patient' : 'Open notes'}
              </Act>
            ) : null}
            {q.now?.state === 'CALLED' ? (
              <>
                {isDoctor ? null : (
                  <Act action={queueStep} hidden={{ id: q.now.id, move: 'start' }} className="btn w-full border-0 bg-accent text-accent-content">
                    Went in
                  </Act>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Act action={queueStep} hidden={{ id: q.now.id, move: 'recall' }} className="btn btn-plain w-full">
                    Call again
                  </Act>
                  <Act action={queueStep} hidden={{ id: q.now.id, move: 'skip' }} className="btn btn-plain w-full">
                    Not here
                  </Act>
                </div>
              </>
            ) : null}
            {q.now?.state === 'IN_SERVICE' ? (
              <Act
                action={queueStep}
                hidden={{ id: q.now.id, move: 'finish' }}
                className={isDoctor ? 'btn btn-plain w-full' : 'btn w-full border-0 bg-accent text-accent-content'}
              >
                Finished
              </Act>
            ) : null}
          </div>
        </section>
      )}

      {over ? null : (
        <div className="grid items-start gap-x-6 gap-y-section lg:grid-cols-2">
          <section data-tour="queue-waiting">
            <h2 className="mb-3">Waiting ({q.waiting.length})</h2>
            {q.waiting.length ? (
              <ul className="panel rows">
                {q.waiting.map((e) =>
                  row(
                    e,
                    e.checked_in_at ? `Arrived ${showTime(e.checked_in_at)}` : '',
                    <RowMenu id={e.id} name={e.full_name} number={label(e.queue_number)} />,
                  ),
                )}
              </ul>
            ) : (
              <Empty>Nobody is waiting.</Empty>
            )}
            {q.aside.length ? (
              <>
                <h2 className="mt-section mb-3">Set aside ({q.aside.length})</h2>
                <ul className="panel rows">
                  {q.aside.map((e) =>
                    row(
                      e,
                      [QUEUE[e.state][1], e.state === 'HELD' ? e.hold_reason : e.skip_reason].filter(Boolean).join(', '),
                      <Act action={queueStep} hidden={{ id: e.id, move: 'restore' }} label={e.full_name}>
                        Put back
                      </Act>,
                    ),
                  )}
                </ul>
              </>
            ) : null}
          </section>
          <section data-tour="queue-expected">
            <h2 className="mb-3">Not arrived ({q.expected.length})</h2>
            {q.expected.length ? (
              <ul className="panel rows">
                {q.expected.map((e) =>
                  row(
                    e,
                    e.patient_number,
                    <Act action={arrived} hidden={{ id: e.appointment_id }} label={e.full_name}>
                      Arrived
                    </Act>,
                  ),
                )}
              </ul>
            ) : (
              <Empty>Everyone booked has arrived.</Empty>
            )}
          </section>
        </div>
      )}

      {q.done.length ? (
        <details className="mt-section" open={over || undefined}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Finished ({q.done.length})</summary>
          <ul className="panel rows mt-2">
            {q.done.map((e) =>
              row(
                e,
                e.patient_number,
                isDoctor && e.state === 'COMPLETED' ? (
                  <Act action={seePatient} hidden={{ id: e.appointment_id }} label={e.full_name}>
                    Notes
                  </Act>
                ) : (
                  <Status tone={QUEUE[e.state][0]}>{QUEUE[e.state][1]}</Status>
                ),
              ),
            )}
          </ul>
        </details>
      ) : null}

      {over ? null : (
        <footer className="actions mt-section border-t border-base-300 pt-6">
          {open ? (
            <Act action={sessionStep} hidden={{ id: s.id, move: 'pause' }}>
              Short break
            </Act>
          ) : null}
          <LateDialog id={s.id} />
          {s.status === 'SCHEDULED' ? null : (
            <Confirm
              trigger="End session"
              title="End this session?"
              body={
                unseen
                  ? `${unseen} ${unseen === 1 ? 'person was' : 'people were'} not seen and will be marked as did not come. This cannot be undone.`
                  : 'Everyone was seen. This cannot be undone.'
              }
              confirm="End session"
              danger={unseen > 0}
              hidden={{ id: s.id }}
              action={endQueue}
            />
          )}
        </footer>
      )}
    </>
  );
}
