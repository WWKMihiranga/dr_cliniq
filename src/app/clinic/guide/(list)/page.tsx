import type { Metadata } from 'next';
import { ManualIndex } from '@/components/guide/manual';
import { one } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Guide' };

export default async function Page({ searchParams }: PageProps<'/clinic/guide'>) {
  const user = await requireClinic();
  return <ManualIndex scope={user.role} base="/clinic/guide" booklet="/print/guide" q={one((await searchParams).q)} />;
}
