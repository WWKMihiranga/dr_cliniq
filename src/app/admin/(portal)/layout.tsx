import { adminSignOut } from '@/app/auth-actions';
import { Shell } from '@/components/shell/shell';
import { requireAdmin } from '@/server/auth/session';
import { guideFor } from '@/server/guide';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const guide = await guideFor(admin.userId, 'ADMIN');
  return (
    <Shell
      place="Platform"
      person={admin.name}
      job="Platform admin"
      signOut={adminSignOut}
      guide={{ portal: 'admin', ...guide }}
      items={[
        { href: '/admin/clinics', label: 'Clinics', icon: 'clinics' },
        { href: '/admin/sms', label: 'SMS', icon: 'messages' },
        { href: '/admin/backups', label: 'Backups', icon: 'backups' },
        { href: '/admin/lists', label: 'Lists', icon: 'lists' },
      ]}
    >
      {children}
    </Shell>
  );
}
