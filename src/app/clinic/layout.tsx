import { clinicSignOut } from '@/app/auth-actions';
import type { NavItem } from '@/components/shell/nav';
import { Shell } from '@/components/shell/shell';
import { type ClinicRole, ROLE_LABEL } from '@/lib/roles';
import { requireClinic } from '@/server/auth/session';

const home: NavItem = { href: '/clinic', label: 'Home', icon: 'home', exact: true };
const account: NavItem = { href: '/clinic/account', label: 'My account', icon: 'account' };
const desk: NavItem[] = [
  { href: '/clinic/bookings', label: 'Bookings', icon: 'bookings' },
  { href: '/clinic/patients', label: 'Patients', icon: 'patients' },
  { href: '/clinic/sessions', label: 'Sessions', icon: 'sessions' },
];
const NAV: Record<ClinicRole, NavItem[]> = {
  MANAGER: [
    home,
    ...desk,
    { href: '/clinic/doctors', label: 'Doctors', icon: 'doctors' },
    { href: '/clinic/messages', label: 'Messages', icon: 'messages' },
    { href: '/clinic/staff', label: 'Staff', icon: 'staff' },
    account,
  ],
  RECEPTIONIST: [home, ...desk, account],
  DOCTOR: [home, { href: '/clinic/patients', label: 'Patients', icon: 'patients' }, { href: '/clinic/calendar', label: 'Calendar', icon: 'sessions' }, account],
  CASHIER: [home, { href: '/clinic/patients', label: 'Patients', icon: 'patients' }, account],
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireClinic();
  const items = NAV[user.role];
  return (
    <Shell place={user.clinicName} person={user.name} job={ROLE_LABEL[user.role]} signOut={clinicSignOut} items={items}>
      {children}
    </Shell>
  );
}
