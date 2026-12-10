import type { Metadata } from 'next';
import { addCatalogItem, toggleCatalogItem } from '@/app/admin/actions';
import { AddItem } from '@/components/admin/add-item';
import { RenameItem } from '@/components/admin/rename-item';
import { PageHead } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { requireAdmin } from '@/server/auth/session';
import { db } from '@/server/db';
import type { CatalogKind } from '@/server/db/types';

export const metadata: Metadata = { title: 'Lists' };
const KINDS: Record<CatalogKind, string> = { specialization: 'Specializations', qualification: 'Qualifications', relationship: 'Relationships' };

export default async function Page({ searchParams }: PageProps<'/admin/lists'>) {
  await requireAdmin();
  const asked = String((await searchParams).kind ?? '');
  const kind: CatalogKind = asked in KINDS ? (asked as CatalogKind) : 'specialization';
  const items = await db().selectFrom('catalog_items').select(['id', 'name', 'active']).where('kind', '=', kind).orderBy('name').execute();
  return (
    <>
      <PageHead title="Lists" sub="Choices that every clinic sees in its forms." />
      <Tabs label="Lists" items={Object.entries(KINDS).map(([k, text]) => ({ href: `/admin/lists?kind=${k}`, text, active: k === kind }))} />
      <AddItem key={kind} kind={kind} action={addCatalogItem} />
      <ul className="panel rows" data-tour="lists">
        {items.map((i) => (
          <li key={i.id} className="flex min-h-14 items-center justify-between gap-4 px-5 py-1.5">
            <span className={i.active ? '' : 'text-mute line-through'}>{i.name}</span>
            <div className="flex items-center gap-4">
              <RenameItem id={i.id} name={i.name} />
              <form action={toggleCatalogItem}>
                <input type="hidden" name="id" value={i.id} />
                <input type="hidden" name="active" value={String(!i.active)} />
                <button type="submit" className="textlink min-h-11 cursor-pointer">
                  {i.active ? 'Hide' : 'Show'}
                  <span className="sr-only"> {i.name}</span>
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
