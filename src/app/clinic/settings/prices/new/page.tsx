import type { Metadata } from 'next';
import { ServiceForm } from '@/components/billing/settings-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Add price' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const s = await readSettings(user);
  return (
    <>
      <PageHead title="Add price" back={{ href: '/clinic/settings/prices', label: 'Prices' }} />
      <FormLayout aside={<Help scope="MANAGER" slug="settings" />}>
        <ServiceForm showTax={s.tax_registered} />
      </FormLayout>
    </>
  );
}
