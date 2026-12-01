import type { Metadata } from 'next';
import { inviteStaff, removeStaff, restoreStaff, withdrawInvite } from '@/app/clinic/actions';
import { InviteForm } from '@/components/clinic/invite-form';
import { Confirm } from '@/components/ui/confirm';
import { Status } from '@/components/ui/status';
import { ROLE_LABEL } from '@/lib/roles';
import { requireClinic } from '@/server/auth/session';
import { listInvites, listStaff } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Staff' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const [staff, invites] = await Promise.all([listStaff(user.tenantId), listInvites(user.tenantId)]);
  return (
    <>
      <h1 className="mb-5">Staff</h1>
      <InviteForm action={inviteStaff} />
      {invites.length ? (
        <section className="mt-9">
          <h2 className="mb-3">Waiting to join</h2>
          <ul className="panel rows">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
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
      <section className="mt-9">
        <h2 className="mb-3">People</h2>
        <ul className="panel rows">
          {staff.map((s) => (
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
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
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
