import type { Metadata } from 'next';
import { endStaffTwoStep, inviteStaff, passwordLink, removeStaff, restoreStaff, withdrawInvite } from '@/app/clinic/actions';
import { InviteForm } from '@/components/clinic/invite-form';
import { Confirm } from '@/components/ui/confirm';
import { CopyLink } from '@/components/ui/copy-link';
import { Status } from '@/components/ui/status';
import { brand } from '@/config/brand';
import { ROLE_LABEL } from '@/lib/roles';
import { requireClinic } from '@/server/auth/session';
import { listInvites, listStaff } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Staff' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const [staff, invites] = await Promise.all([listStaff(user.tenantId), listInvites(user.tenantId)]);
  return (
    <>
      <h1 className="mb-6">Staff</h1>
      <div data-tour="invite">
        <InviteForm action={inviteStaff} />
      </div>
      {invites.length ? (
        <section className="mt-section">
          <h2 className="mb-3">Waiting to join</h2>
          <ul className="panel rows">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-semibold break-all">{i.email}</p>
                  <p className="text-sm text-mute">{ROLE_LABEL[i.role]}</p>
                </div>
                <Confirm
                  trigger="Cancel invite"
                  title="Cancel this invite?"
                  body={`The link sent to ${i.email} will stop working.`}
                  confirm="Cancel invite"
                  danger
                  hidden={{ id: i.id }}
                  action={withdrawInvite}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="mt-section" data-tour="people">
        <h2 className="mb-3">People</h2>
        <ul className="panel rows">
          {staff.map((s) => (
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
              <div className="min-w-0">
                <p className="font-semibold">{s.name}</p>
                <p className="text-sm break-all text-mute">
                  {ROLE_LABEL[s.role]}, {s.email}
                </p>
              </div>
              <Status tone={s.active ? 'good' : 'off'}>{s.active ? 'Active' : 'Removed'}</Status>
              <div className="col-span-2 sm:col-span-1 sm:justify-self-end">
                {s.user_id === user.userId || s.role === 'MANAGER' ? null : s.active ? (
                  <Confirm
                    trigger="Remove"
                    title={`Remove ${s.name}?`}
                    body="They are signed out now and cannot sign in again. Their past work stays."
                    confirm="Remove"
                    danger
                    hidden={{ id: s.id }}
                    action={removeStaff}
                  />
                ) : (
                  <Confirm
                    trigger="Bring back"
                    title={`Bring back ${s.name}?`}
                    body="They can sign in again with their old password."
                    confirm="Bring back"
                    hidden={{ id: s.id }}
                    action={restoreStaff}
                  />
                )}
              </div>
              {s.active && s.user_id !== user.userId && s.role !== 'MANAGER' ? (
                <details className="col-span-full">
                  <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
                    Cannot sign in?<span className="sr-only"> {s.name}</span>
                  </summary>
                  {s.role === 'DOCTOR' ? (
                    <p className="py-2 text-sm text-mute sm:max-w-lg">
                      To keep medical notes safe, only {brand.name} support can give a doctor a new password or turn off their two-step sign in. They can also
                      use “Forgot password” on the sign-in page if email is set up.
                    </p>
                  ) : (
                    <div className="grid gap-4 py-2 sm:max-w-lg">
                      <p className="text-sm text-mute">Send them this link yourself. It works once, for 2 hours, and lets them choose a new password.</p>
                      <CopyLink action={passwordLink} id={s.id} ask="New password link" />
                      {s.two_step ? (
                        <div>
                          <Confirm
                            trigger="Lost their phone"
                            title={`Turn off two-step sign in for ${s.name}?`}
                            body="Do this only if you have spoken to them. They can set it up again afterwards."
                            confirm="Turn off"
                            danger
                            hidden={{ id: s.id }}
                            action={endStaffTwoStep}
                          />
                        </div>
                      ) : null}
                    </div>
                  )}
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
