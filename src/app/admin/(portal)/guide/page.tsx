import type { Metadata } from 'next';
import { ManualIndex } from '@/components/guide/manual';
import { one } from '@/components/ui/page';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Guide' };

export default async function Page({ searchParams }: PageProps<'/admin/guide'>) {
  await requireAdmin();
  return <ManualIndex scope="ADMIN" base="/admin/guide" booklet="/admin/booklet" q={one((await searchParams).q)} />;
}
