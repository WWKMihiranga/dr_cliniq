import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hideService } from '@/app/clinic/billing-actions';
import { ServiceForm } from '@/components/billing/settings-forms';
import { Help } from '@/components/guide/manual';
import { Confirm } from '@/components/ui/confirm';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { listServices, readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Change price' };

export default async function Page({ params }: PageProps<'/clinic/settings/prices/[id]'>) {
  const user = await requireClinic('MANAGER');
  const { id } = await params;
  const [all, settings] = await Promise.all([listServices(user, { active: true }), readSettings(user)]);
  const s = all.find((x) => x.id === id);
  if (!s) notFound();
  return (
    <>
      <PageHead title={s.name} back={{ href: '/clinic/settings/prices', label: 'Prices' }}>
        <Confirm
          trigger="Stop offering"
          title={`Stop offering ${s.name}?`}
          body="It is no longer shown at the cashier. Old bills do not change."
          confirm="Stop offering"
          danger
          hidden={{ id: s.id }}
          action={hideService}
        />
      </PageHead>
      <FormLayout aside={<Help scope="MANAGER" slug="settings" />}>
        <ServiceForm
          showTax={settings.tax_registered}
          initial={{
            id: s.id,
            name: s.name,
            description: s.description ?? '',
            price: s.price.replace(/\.00$/, ''),
            category: s.category,
            tax: s.tax_classification,
            onEveryVisit: s.on_every_visit ? 'on' : '',
            code: s.code,
          }}
        />
      </FormLayout>
    </>
  );
}
