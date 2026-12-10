import { UserRoundSearch } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { WaitList } from '@/components/billing/lists';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { showDay, showTime } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { waitingToPay } from '@/server/billing/bills';

export const metadata: Metadata = { title: 'Cashier' };
const PATH = '/clinic/cashier';

export default async function Page({ searchParams }: PageProps<'/clinic/cashier'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const query = await searchParams;
  const q = one(query.q);
  const when = one(query.when) === 'earlier' ? 'earlier' : 'today';
  const rows = await waitingToPay(user, { when, q });
  const groups = [...new Set(rows.map((r) => r.session_id))].map((id) => rows.filter((r) => r.session_id === id));
  return (
    <>
      <PageHead title="Cashier" sub="Patients the doctor has finished with">
        <Link href={`${PATH}/bill`} className="btn btn-plain" data-tour="new-bill">
          <UserRoundSearch className="size-4" aria-hidden /> Another patient
        </Link>
      </PageHead>
      <Tabs
        tour="cashier-tabs"
        label="Cashier"
        items={[
          { href: PATH, text: 'Today', active: when === 'today' },
          { href: `${PATH}?when=earlier`, text: 'Earlier', active: when === 'earlier' },
        ]}
      />
      <Filters action={PATH} hidden={{ when: when === 'earlier' ? when : undefined }}>
        <SearchInput label="Name, patient or booking number" value={q} />
      </Filters>
      <div data-tour="cashier-list">
        {groups.length ? (
          groups.map((g) => {
            const first = g[0];
            if (!first) return null;
            return (
              <section key={first.session_id} className="mb-section">
                <h2 className="mb-3">
                  {first.display_name}, {when === 'earlier' ? `${showDay(first.local_date)}, ` : ''}
                  {showTime(first.start_at)}
                </h2>
                <WaitList rows={g} />
              </section>
            );
          })
        ) : (
          <Empty>{q ? 'Nobody waiting matches that.' : when === 'today' ? 'Nobody is waiting to pay.' : 'Nothing left from the last 60 days.'}</Empty>
        )}
      </div>
    </>
  );
}
