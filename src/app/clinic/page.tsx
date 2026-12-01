import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Status } from '@/components/ui/status';
import { requireClinic } from '@/server/auth/session';
import { listInvites, listStaff } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Home' };

export default async function Page() {
  const user = await requireClinic();
  const first = user.name.split(' ')[0];
  if (user.role !== 'MANAGER') {
    return (
      <>
        <h1>Hello, {first}</h1>
        <p className="mt-2 text-mute">Your account is ready. Your daily work will appear here as each part of the system opens.</p>
      </>
    );
  }
  const [staff, invites] = await Promise.all([listStaff(user.tenantId), listInvites(user.tenantId)]);
  const team = staff.filter((s) => s.active && s.role !== 'MANAGER').length;
  return (
    <>
      <h1>Hello, {first}</h1>
      <p className="mt-2 mb-6 text-mute">Here is what to do to get {user.clinicName} ready.</p>
      <ol className="panel rows">
        <li className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2>Clinic account</h2>
            <p className="text-mute">Approved and ready.</p>
          </div>
          <Status tone="good">Done</Status>
        </li>
        <li>
          <Link href="/clinic/staff" className="nudge flex items-center justify-between gap-4 p-5 hover:bg-base-200">
            <div>
              <h2>Invite your team</h2>
              <p className="text-mute">
                {team ? `${team} joined` : 'Add your receptionist and cashier'}
                {invites.length ? `, ${invites.length} waiting to join` : ''}.
              </p>
            </div>
            <ArrowRight className="size-5 flex-none" aria-hidden />
          </Link>
        </li>
      </ol>
    </>
  );
}
