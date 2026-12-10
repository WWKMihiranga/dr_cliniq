import { clinicSignOut } from '@/app/auth-actions';
import type { NavItem } from '@/components/shell/nav';
import { Shell } from '@/components/shell/shell';
import { type ClinicRole, ROLE_LABEL } from '@/lib/roles';
import { requireClinic } from '@/server/auth/session';
import { guideFor } from '@/server/guide';

const home: NavItem = { href: '/clinic', label: 'Home', icon: 'home', exact: true };
const account: NavItem = { href: '/clinic/account', label: 'My account', icon: 'account' };
const desk: NavItem[] = [
  { href: '/clinic/bookings', label: 'Bookings', icon: 'bookings' },
  { href: '/clinic/patients', label: 'Patients', icon: 'patients' },
  { href: '/clinic/sessions', label: 'Sessions', icon: 'sessions' },
];
const till: NavItem[] = [
  { href: '/clinic/cashier', label: 'Cashier', icon: 'cashier' },
  { href: '/clinic/bills', label: 'Bills', icon: 'bills' },
];
const reports: NavItem = { href: '/clinic/reports', label: 'Reports', icon: 'reports' };
const NAV: Record<ClinicRole, NavItem[]> = {
  MANAGER: [
    home,
    ...desk,
    ...till,
    { href: '/clinic/doctors', label: 'Doctors', icon: 'doctors' },
    reports,
    { href: '/clinic/messages', label: 'Messages', icon: 'messages' },
    { href: '/clinic/staff', label: 'Staff', icon: 'staff' },
    { href: '/clinic/settings', label: 'Settings', icon: 'settings' },
    account,
  ],
  RECEPTIONIST: [home, ...desk, account],
  DOCTOR: [home, { href: '/clinic/patients', label: 'Patients', icon: 'patients' }, { href: '/clinic/calendar', label: 'Calendar', icon: 'sessions' }, account],
  CASHIER: [home, ...till, { href: '/clinic/patients', label: 'Patients', icon: 'patients' }, reports, account],
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireClinic();
  const items = NAV[user.role];
  const guide = await guideFor(user.userId, user.role);
  return (
    <Shell place={user.clinicName} person={user.name} job={ROLE_LABEL[user.role]} signOut={clinicSignOut} items={items} guide={{ portal: 'clinic', ...guide }}>
      {children}
    </Shell>
  );
}
