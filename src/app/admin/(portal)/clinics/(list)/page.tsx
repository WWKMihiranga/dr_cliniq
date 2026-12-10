import type { Metadata } from 'next';
import Link from 'next/link';
import { approve, reactivate, reject, retrySetup, suspend } from '@/app/admin/actions';
import { Confirm } from '@/components/ui/confirm';
import { one, PageHead, Pager } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { Tabs } from '@/components/ui/tabs';
import { legalReady } from '@/config/legal';
import { requireAdmin } from '@/server/auth/session';
import type { TenantStatus } from '@/server/db/types';
import { ADMIN_PAGE, listClinics, listRegistrations } from '@/server/platform/clinics';

export const metadata: Metadata = { title: 'Clinics' };

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Colombo' });
const STATUS: Record<TenantStatus, ['good' | 'wait' | 'bad' | 'off', string]> = {
  ACTIVE: ['good', 'Active'],
  PROVISIONING: ['wait', 'Setting up'],
  SUSPENDED: ['off', 'Suspended'],
  FAILED: ['bad', 'Setup failed'],
};

function Facts({ owner, email, mobile, address }: { owner: string | null; email: string | null; mobile: string | null; address: string | null }) {
  return (
    <p className="mt-1 text-sm break-words text-mute">
      {owner}
      <br />
      {email}
      <br />
      <span className="num">{mobile}</span>
      <br />
      {address}
    </p>
  );
}

export default async function Page({ searchParams }: PageProps<'/admin/clinics'>) {
  await requireAdmin();
  const query = await searchParams;
  const tab = one(query.show);
  const view = tab === 'clinics' || tab === 'rejected' ? tab : 'requests';
  const asked = Number(one(query.page)) || 1;
  const none = { items: [], total: 0, page: 1 };
  const [waiting, opened, refused] = await Promise.all([
    listRegistrations('PENDING', view === 'requests' ? asked : 1),
    view === 'clinics' ? listClinics(asked) : none,
    view === 'rejected' ? listRegistrations('REJECTED', asked) : none,
  ]);
  const [requests, clinics, rejected] = [waiting.items, opened.items, refused.items];
  const shown = view === 'clinics' ? opened : view === 'rejected' ? refused : waiting;
  return (
    <>
      <PageHead title="Clinics" sub="Requests to join, and every clinic on the system" />
      {legalReady() ? null : (
        <p className="mb-6 border-s-4 border-accent ps-3">
          The privacy notice and terms are still drafts. Have a lawyer approve them and fill in the company details before real clinics join.
        </p>
      )}
      <Tabs
        tour="clinic-tabs"
        label="Clinic lists"
        items={[
          { href: '/admin/clinics', text: `New requests (${waiting.total})`, active: view === 'requests' },
          { href: '/admin/clinics?show=clinics', text: 'Clinics', active: view === 'clinics' },
          { href: '/admin/clinics?show=rejected', text: 'Rejected', active: view === 'rejected' },
        ]}
      />
      {view === 'requests' ? (
        <ul className="panel rows" data-tour="requests">
          {requests.map((r) => (
            <li key={r.id} className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <h2>{r.clinic_name}</h2>
                <Facts owner={r.owner_name} email={r.email} mobile={r.mobile} address={r.address} />
                <p className="mt-1 text-sm text-mute">Sent {date.format(r.created_at)}</p>
                {Number(r.repeats) > 0 ? (
                  <p className="mt-2 border-s-4 border-accent ps-3 text-sm">
                    The same email or clinic name was used in {Number(r.repeats) === 1 ? 'another request' : `${r.repeats} other requests`}. Check it is not
                    sent twice.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-3">
                <Confirm
                  trigger="Reject"
                  title={`Reject ${r.clinic_name}?`}
                  body="They will not be able to sign in."
                  reason="Why?"
                  confirm="Reject"
                  danger
                  hidden={{ id: r.id }}
                  action={reject}
                />
                <Confirm
                  trigger="Approve"
                  triggerClass="btn btn-primary"
                  title={`Approve ${r.clinic_name}?`}
                  body={`This opens a private workspace and lets ${r.owner_name} sign in as manager.`}
                  confirm="Approve"
                  hidden={{ id: r.id }}
                  action={approve}
                />
              </div>
            </li>
          ))}
          {requests.length === 0 ? <li className="p-8 text-center text-mute">No new requests. They appear here when a clinic registers.</li> : null}
        </ul>
      ) : null}
      {view === 'clinics' ? (
        <ul className="panel rows">
          {clinics.map((c) => (
            <li key={c.id} className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_8rem_9rem] sm:items-center">
              <div>
                <h2>
                  <Link href={`/admin/clinics/${c.id}`} className="hover:underline">
                    {c.clinic_name}
                  </Link>
                </h2>
                <Facts owner={c.owner_name} email={c.email} mobile={c.mobile} address={c.address} />
              </div>
              <Status tone={STATUS[c.status][0]}>{STATUS[c.status][1]}</Status>
              <div className="sm:justify-self-end">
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
                {c.status === 'FAILED' || c.status === 'PROVISIONING' ? (
                  <Confirm
                    trigger="Try again"
                    title="Try setup again?"
                    body={c.failure_reason ?? 'Setup did not finish.'}
                    confirm="Try again"
                    hidden={{ id: c.id }}
                    action={retrySetup}
                  />
                ) : null}
              </div>
            </li>
          ))}
          {clinics.length === 0 ? <li className="p-8 text-center text-mute">No clinics yet. Approve a request to add the first one.</li> : null}
        </ul>
      ) : null}
      {view === 'rejected' ? (
        <ul className="panel rows">
          {rejected.map((r) => (
            <li key={r.id} className="p-5">
              <h2>{r.clinic_name}</h2>
              <p className="text-sm text-mute">{r.rejection_reason}</p>
            </li>
          ))}
          {rejected.length === 0 ? <li className="p-8 text-center text-mute">Nothing has been rejected.</li> : null}
        </ul>
      ) : null}
      <Pager path="/admin/clinics" query={{ show: view === 'requests' ? undefined : view }} page={shown.page} total={shown.total} size={ADMIN_PAGE} />
    </>
  );
}
