import type { Metadata } from 'next';
import { downloadClinic } from '@/app/clinic/actions';
import { SettingsTabs } from '@/components/billing/settings-tabs';
import { Help } from '@/components/guide/manual';
import { DownloadForm } from '@/components/ui/download-form';
import { FormLayout, PageHead } from '@/components/ui/page';
import { showStamp } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { exportHistory } from '@/server/backup/export';

export const metadata: Metadata = { title: 'Your data' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const history = await exportHistory(user);
  return (
    <>
      <PageHead title="Settings" />
      <SettingsTabs at="/clinic/settings/backup" />
      <FormLayout aside={<Help scope="MANAGER" slug="your-data" />}>
        <section className="panel max-w-2xl p-pad" data-tour="download-data">
          <h2>Download all your data</h2>
          <p className="mt-2 mb-5 text-mute">
            One zip file with everything: patients, bookings, visit notes, prescriptions, bills and payments. Each part opens in Excel. Take a copy whenever you
            like.
          </p>
          <DownloadForm
            action={downloadClinic}
            trigger="Download"
            triggerClass="btn btn-primary w-full"
            title="Download all your data?"
            body="The file holds medical records and is not locked. Keep it somewhere only you can open."
          />
        </section>
        <p className="mt-5 max-w-2xl text-mute">
          The whole system is also backed up every night for you, so a lost file or computer here does not lose your records.
        </p>
        {history.length ? (
          <section className="mt-section max-w-2xl">
            <h2 className="mb-3">Earlier downloads</h2>
            <ul className="panel rows">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5">
                  <span className="font-semibold">{h.name ?? 'Someone'}</span>
                  <span className="text-mute">{showStamp(h.created_at)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </FormLayout>
    </>
  );
}
