import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { reactivate, suspend, switchClinicSms } from '@/app/admin/actions';
import { endDoctorTwoStep, endManagerTwoStep, passwordLinkForDoctor, passwordLinkForManager } from '@/app/admin/backup-actions';
import { MessageList, Totals } from '@/components/clinic/message-list';
import { Confirm } from '@/components/ui/confirm';
import { CopyLink } from '@/components/ui/copy-link';
import { Empty, Facts, one, PageHead, Pager } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { showPhone } from '@/lib/phone';
import { showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { clinicDoctors } from '@/server/auth/reset';
import { requireAdmin } from '@/server/auth/session';
import { db } from '@/server/db';
import { listMessages, SMS_PAGE } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Clinic' };

export default async function Page({ params, searchParams }: PageProps<'/admin/clinics/[id]'>) {
  await requireAdmin();
  const id = uuid.safeParse((await params).id);
  const c = id.success
    ? await db()
        .selectFrom('tenants as t')
        .leftJoin('registrations as r', 'r.tenant_id', 't.id')
        .selectAll('t')
        .select(['r.owner_name', 'r.email', 'r.mobile', 'r.address'])
        .where('t.id', '=', id.data)
        .executeTakeFirst()
    : undefined;
  if (!c) notFound();
  const ready = c.status === 'ACTIVE' || c.status === 'SUSPENDED';
  const page = Math.max(1, Math.floor(Number(one((await searchParams).page))) || 1);
  const [messages, doctors] = ready ? await Promise.all([listMessages(c.schema_name, { page }), clinicDoctors(c.id)]) : [null, []];
  return (
    <>
      <PageHead title={c.clinic_name} back={{ href: '/admin/clinics?show=clinics', label: 'Clinics' }}>
        {c.status === 'ACTIVE' ? (
          <Confirm
            trigger="Suspend"
            title={`Suspend ${c.clinic_name}?`}
            body="Everyone in this clinic is signed out and cannot sign in until you turn it back on. No data is deleted."
            confirm="Suspend"
            danger
            hidden={{ id: c.id }}
            action={suspend}
          />
        ) : null}
        {c.status === 'SUSPENDED' ? (
          <Confirm
            trigger="Turn back on"
            title={`Turn ${c.clinic_name} back on?`}
            body="Staff can sign in again straight away."
            confirm="Turn on"
            hidden={{ id: c.id }}
            action={reactivate}
          />
        ) : null}
      </PageHead>
      {/* SMS is the thing looked up most, so it comes first: beside the details on a laptop, straight under the name below that. */}
      <div className="grid gap-section lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        {messages ? (
          <section className="panel p-pad lg:order-2" aria-labelledby="sms-title">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex items-center gap-3">
                <h2 id="sms-title">SMS</h2>
                <Status tone={c.sms_enabled ? 'good' : 'off'}>{c.sms_enabled ? 'On' : 'Off'}</Status>
              </div>
              <Confirm
                trigger={c.sms_enabled ? 'Turn off' : 'Turn on'}
                title={c.sms_enabled ? 'Turn SMS off for this clinic?' : 'Turn SMS on for this clinic?'}
                body={
                  c.sms_enabled ? 'No more messages go to their patients.' : 'The clinic can now send messages. They choose which ones in their own settings.'
                }
                confirm={c.sms_enabled ? 'Turn off' : 'Turn on'}
                danger={c.sms_enabled}
                hidden={{ id: c.id, on: String(!c.sms_enabled) }}
                action={switchClinicSms}
              />
            </div>
            <Totals t={messages.totals} inside />
          </section>
        ) : null}
        <div className="grid min-w-0 gap-section">
          <Facts
            items={[
              ['Owner', c.owner_name],
              ['Email', c.email],
              [
                'Mobile',
                c.mobile ? (
                  <span key="m" className="num">
                    {showPhone(c.mobile)}
                  </span>
                ) : null,
              ],
              ['Address', c.address],
              ['Opened', showStamp(c.created_at)],
            ]}
          />
          {ready ? (
            <section>
              <h2>Manager cannot sign in?</h2>
              <p className="mt-1 mb-4 text-mute">Check who they are first. The link works once, for 2 hours.</p>
              <div className="flex flex-wrap items-start gap-3">
                <CopyLink action={passwordLinkForManager} id={c.id} ask="New password link" />
                <Confirm
                  trigger="Lost their phone"
                  title="Turn off two-step sign in for the manager?"
                  body="Do this only after checking who they are. They can set it up again afterwards."
                  confirm="Turn off"
                  danger
                  hidden={{ id: c.id }}
                  action={endManagerTwoStep}
                />
              </div>
            </section>
          ) : null}
          {ready && doctors.length ? (
            <section>
              <h2>Doctor cannot sign in?</h2>
              <p className="mt-1 mb-4 text-mute">Only you can help a doctor, so nobody else can sign notes in their name. Check who they are first.</p>
              <ul className="panel rows">
                {doctors.map((d) => (
                  <li key={d.id}>
                    <details className="px-5 py-3">
                      <summary className="min-h-11 cursor-pointer content-center">
                        <span className="font-semibold">{d.name}</span>
                        <span className="block text-sm break-all text-mute">{d.email}</span>
                      </summary>
                      <div className="flex flex-wrap items-start gap-3 py-2">
                        <CopyLink action={passwordLinkForDoctor} id={d.id} ask="New password link" />
                        {d.two_step ? (
                          <Confirm
                            trigger="Lost their phone"
                            title={`Turn off two-step sign in for ${d.name}?`}
                            body="Do this only after checking who they are. They can set it up again afterwards."
                            confirm="Turn off"
                            danger
                            hidden={{ id: d.id }}
                            action={endDoctorTwoStep}
                          />
                        ) : null}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      {messages ? (
        <section className="mt-section" aria-labelledby="messages-title">
          <h2 id="messages-title" className="mb-4">
            Messages
          </h2>
          {messages.items.length ? <MessageList rows={messages.items} /> : <Empty>No messages yet.</Empty>}
          <Pager path={`/admin/clinics/${c.id}`} query={{}} page={page} total={messages.totals.total} size={SMS_PAGE} />
        </section>
      ) : null}
    </>
  );
}
