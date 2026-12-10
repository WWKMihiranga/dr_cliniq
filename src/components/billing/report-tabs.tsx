import { Tabs } from '@/components/ui/tabs';
import { REPORTS, type ReportKind, reportsFor } from '@/lib/reports';
import type { ClinicRole } from '@/lib/roles';

export function ReportTabs({ role, at }: { role: ClinicRole; at: ReportKind | 'overview' }) {
  return (
    <Tabs
      tour="report-tabs"
      label="Reports"
      items={[
        ...(role === 'MANAGER' ? [{ href: '/clinic/reports', text: 'Overview', active: at === 'overview' }] : []),
        ...reportsFor(role).map((k) => ({ href: `/clinic/reports/${k}`, text: REPORTS[k], active: at === k })),
      ]}
    />
  );
}
