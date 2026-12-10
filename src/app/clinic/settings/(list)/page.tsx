import type { Metadata } from 'next';
import { DetailsForm } from '@/components/billing/settings-forms';
import { SettingsTabs } from '@/components/billing/settings-tabs';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Settings' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const s = await readSettings(user);
  return (
    <>
      <PageHead title="Settings" sub="Printed on prescriptions, bills and receipts" />
      <SettingsTabs at="/clinic/settings" />
      <FormLayout aside={<Help scope="MANAGER" slug="settings" />}>
        <div data-tour="clinic-details">
          <DetailsForm initial={{ displayName: s.display_name || user.clinicName, address: s.address, contact: s.contact, version: String(s.version) }} />
        </div>
      </FormLayout>
    </>
  );
}
