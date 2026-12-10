import type { Metadata } from 'next';
import { Booklet } from '@/components/guide/manual';
import { PrintButton } from '@/components/print-button';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Guide', robots: { index: false } };

/** The platform admin's manual, to print or keep as a PDF. */
export default async function Page() {
  await requireAdmin();
  return (
    <main data-theme="light" className="sheet-a4 mx-auto min-h-dvh max-w-3xl bg-white px-5 py-8 text-black sm:px-10 print:text-[0.875rem] print:leading-snug">
      <PrintButton />
      <Booklet scope="ADMIN" place="Platform" />
    </main>
  );
}
