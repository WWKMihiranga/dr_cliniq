import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pauseSchedule, resumeSchedule, reviewDoctor, turnOffDoctor, turnOnDoctor } from '@/app/clinic/desk-actions';
import { DoctorInvite, ExtendForm, ResizeForm } from '@/components/clinic/doctor-forms';
import { Confirm } from '@/components/ui/confirm';
import { Empty, Facts, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { CREDENTIAL } from '@/lib/labels';
import { showPhone } from '@/lib/phone';
import { overnight, showClock, showDay, WEEKDAYS } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { doctorAccount, futureSessions, getDoctor } from '@/server/clinic/doctors';
import { listSchedules } from '@/server/clinic/schedules';

export const metadata: Metadata = { title: 'Doctor' };

export default async function Page({ params, searchParams }: PageProps<'/clinic/doctors/[id]'>) {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse((await params).id);
  const d = id.success ? await getDoctor(user, id.data) : undefined;
  if (!d) notFound();
  const [schedules, account, future] = await Promise.all([listSchedules(user, d.id), doctorAccount(user, d.id), futureSessions(user, d.id)]);
  const on = d.status === 'ACTIVE';
  const review = d.credential_review_status;
  return (
    <>
      <PageHead title={d.display_name} sub={`${d.specialization_name ?? ''}, ${d.registration_number}`} back={{ href: '/clinic/doctors', label: 'Doctors' }}>
        <Link href={`/clinic/doctors/${d.id}/edit`} className="btn btn-plain">
          Change details
        </Link>
        {on ? (
          <Confirm
            trigger="Turn off"
            title={`Turn off ${d.display_name}?`}
            body={
              future.booked.length
                ? `Patients are booked in ${future.booked.length} coming session${future.booked.length === 1 ? '' : 's'}. Move or cancel those bookings first.`
                : `No new bookings can be made.${future.empty.length ? ` ${future.empty.length} empty coming session${future.empty.length === 1 ? ' is' : 's are'} cancelled and weekly schedules stop.` : ''}`
            }
            confirm="Turn off"
            danger
            hidden={{ id: d.id }}
            action={turnOffDoctor}
          />
        ) : (
          <Confirm
            trigger="Turn on"
            triggerClass="btn btn-primary"
            title={`Turn on ${d.display_name}?`}
            body="They can have sessions and bookings again. Start their weekly schedules yourself afterwards."
            confirm="Turn on"
            hidden={{ id: d.id }}
            action={turnOnDoctor}
          />
        )}
      </PageHead>

      {(await searchParams).recheck === '1' && review !== 'VERIFIED' ? (
        <p role="status" className="mb-6 border-s-4 border-accent ps-3">
          The SLMC number changed, so the papers need checking again. Until then {d.display_name} cannot sign, and the number is not printed.
        </p>
      ) : null}
      <section className="mb-section" data-tour="doctor-schedule">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2>Weekly schedule</h2>
          {on ? (
            <Link href={`/clinic/doctors/${d.id}/schedule`} className="btn btn-plain">
              <Plus className="size-4" aria-hidden /> Add
            </Link>
          ) : null}
        </div>
        {schedules.length ? (
          <ul className="panel rows">
            {schedules.map((s) => (
              <li key={s.id} className="px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div>
                    <p className="font-semibold">
                      {WEEKDAYS[s.weekday]}, {showClock(s.local_start_time)} to {showClock(s.local_end_time)}
                      {overnight(s.local_start_time, s.local_end_time) ? ' next day' : ''}
                    </p>
                    <p className="text-sm text-mute">
                      {s.default_capacity} patients, {s.expected_duration_minutes} minutes each
                      {s.effective_until ? `, until ${showDay(s.effective_until)}` : ''}
                    </p>
                  </div>
                  <Status tone={s.is_active ? 'good' : 'off'}>{s.is_active ? 'Running' : 'Stopped'}</Status>
                </div>
                {s.is_active ? (
                  <details className="mt-2">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold">Change</summary>
                    <div className="grid gap-6 pt-3 pb-2 sm:max-w-md">
                      <ResizeForm id={s.id} capacity={s.default_capacity} minutes={s.expected_duration_minutes} />
                      <ExtendForm id={s.id} />
                      <div>
                        <Confirm
                          trigger="Stop this schedule"
                          title="Stop this schedule?"
                          body="Empty coming sessions are cancelled. Sessions with patients stay, so you can tell them first."
                          reason="Why?"
                          confirm="Stop"
                          danger
                          hidden={{ id: s.id }}
                          action={pauseSchedule}
                        />
                      </div>
                    </div>
                  </details>
                ) : on ? (
                  <div className="mt-3">
                    <Confirm
                      trigger="Start again"
                      title="Start this schedule again?"
                      body="Sessions are made for the next 3 months."
                      confirm="Start"
                      hidden={{ id: s.id }}
                      action={resumeSchedule}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No weekly hours yet. Add them once and sessions are made for you.</Empty>
        )}
      </section>

      <section className="mb-section grid gap-6 lg:grid-cols-2">
        <div className="panel p-pad" data-tour="doctor-papers">
          <h2>Papers</h2>
          <p className="mt-2 mb-4">
            <Status tone={CREDENTIAL[review][0]}>{CREDENTIAL[review][1]}</Status>
          </p>
          <p className="mb-4 text-mute">A doctor can sign notes and prescriptions only after you check their papers.</p>
          <div className="actions">
            {review !== 'VERIFIED' ? (
              <Confirm
                trigger="Mark as checked"
                title="Papers checked?"
                body={`${d.council_number ? `Their SLMC number is ${d.council_number}.` : 'No SLMC number was added, so prescriptions will print without one.'} This lets ${d.display_name} sign medical records.`}
                confirm="Yes, checked"
                hidden={{ id: d.id, status: 'VERIFIED' }}
                action={reviewDoctor}
              />
            ) : null}
            {review !== 'SUSPENDED' ? (
              <Confirm
                trigger="Suspend"
                title={`Suspend ${d.display_name}?`}
                body="They can no longer see patients in the system. Their past records stay."
                confirm="Suspend"
                danger
                hidden={{ id: d.id, status: 'SUSPENDED' }}
                action={reviewDoctor}
              />
            ) : null}
          </div>
        </div>
        <div className="panel p-pad" data-tour="doctor-sign-in">
          <h2>Sign in</h2>
          {account.state === 'joined' ? <p className="mt-2 break-all text-mute">Signs in with {account.email}.</p> : null}
          {account.state === 'invited' ? <p className="mt-2 break-all text-mute">Invite sent to {account.email}. Waiting for them to join.</p> : null}
          {account.state === 'none' ? <p className="mt-2 text-mute">No account yet.</p> : null}
          {account.state !== 'joined' && on ? <DoctorInvite id={d.id} email={account.email ?? d.email ?? ''} /> : null}
        </div>
      </section>

      <Facts
        items={[
          ['Full name', d.full_name],
          ['Qualification', d.qualification_name],
          ['SLMC number', d.council_number ?? 'Not added'],
          [
            'Mobile',
            d.contact_number ? (
              <span key="m" className="num">
                {showPhone(d.contact_number)}
              </span>
            ) : null,
          ],
          ['Email', d.email],
        ]}
      />
    </>
  );
}
