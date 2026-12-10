import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { unhideService } from '@/app/clinic/billing-actions';
import { ServiceForm } from '@/components/billing/settings-forms';
import { SettingsTabs } from '@/components/billing/settings-tabs';
import { Act } from '@/components/ui/act';
import { Empty, PageHead } from '@/components/ui/page';
import { SidePanel } from '@/components/ui/side-panel';
import { SERVICE_KIND } from '@/lib/labels';
import { cents, rupees } from '@/lib/money';
import { requireClinic } from '@/server/auth/session';
import { listServices, readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Prices' };
const PATH = '/clinic/settings/prices';

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const [all, settings] = await Promise.all([listServices(user), readSettings(user)]);
  const shown = all.filter((s) => s.active);
  const hidden = all.filter((s) => !s.active);
  return (
    <>
      <PageHead title="Settings">
        <SidePanel
          tour="add-price"
          title="Add price"
          triggerClass="btn btn-primary"
          trigger={
            <>
              <Plus className="size-4" aria-hidden /> Add price
            </>
          }
        >
          <ServiceForm showTax={settings.tax_registered} />
        </SidePanel>
      </PageHead>
      <SettingsTabs at={PATH} />
      {shown.length ? (
        <ul className="panel rows" data-tour="prices-list">
          {shown.map((s) => (
            <li key={s.id}>
              <Link href={`${PATH}/${s.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3.5 hover:bg-base-200">
                <span className="min-w-0">
                  <span className="block font-semibold">{s.name}</span>
                  <span className="block text-sm text-mute">
                    {[SERVICE_KIND[s.category], s.on_every_visit ? 'on every visit' : null].filter(Boolean).join(', ')}
                  </span>
                </span>
                <span className="num text-end font-semibold">
                  {cents(s.price) === 0n ? <span className="font-normal text-mute">Asked each time</span> : rupees(s.price)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No prices yet.</Empty>
      )}
      {hidden.length ? (
        <details className="mt-section">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Not offered now ({hidden.length})</summary>
          <ul className="panel rows mt-2">
            {hidden.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span>{s.name}</span>
                <Act action={unhideService} hidden={{ id: s.id }} label={s.name}>
                  Offer again
                </Act>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
