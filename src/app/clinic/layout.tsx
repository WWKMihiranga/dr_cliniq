import { clinicSignOut } from '@/app/auth-actions';
import type { NavItem } from '@/components/shell/nav';
import { Shell } from '@/components/shell/shell';
import { ROLE_LABEL } from '@/lib/roles';
import { requireClinic } from '@/server/auth/session';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireClinic();
  const items: NavItem[] = [
    { href: '/clinic', label: 'Home', icon: 'home', exact: true },
    ...(user.role === 'MANAGER' ? [{ href: '/clinic/staff', label: 'Staff', icon: 'staff' } as const] : []),
    { href: '/clinic/account', label: 'My account', icon: 'account' },
  ];
  return (
    <Shell place={user.clinicName} person={user.name} job={ROLE_LABEL[user.role]} signOut={clinicSignOut} items={items}>
      {children}
    </Shell>
  );
}
