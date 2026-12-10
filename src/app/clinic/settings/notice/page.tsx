import { Printer } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoticeForm } from '@/components/billing/settings-forms';
import { SettingsTabs } from '@/components/billing/settings-tabs';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { readSettings } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Patient notice' };

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const s = await readSettings(user);
  const ready = Boolean(s.address && s.contact);
  return (
    <>
      <PageHead title="Settings" />
      <SettingsTabs at="/clinic/settings/notice" />
      <FormLayout aside={<Help scope="MANAGER" slug="settings" />}>
        <section className="panel mb-section max-w-2xl p-pad">
          <h2>Tell patients about their information</h2>
          <p className="mt-2 mb-5 text-mute">
            The law asks clinics to tell patients when they take their details. Print this page with your clinic’s name and put it where patients register.
          </p>
          {ready ? (
            <a href="/print/patient-notice" target="_blank" rel="noreferrer" className="btn btn-primary w-full">
              <Printer className="size-4" aria-hidden /> Print notice
            </a>
          ) : (
            <p className="border-s-4 border-accent ps-3">
              First add your clinic’s address and phone in{' '}
              <Link href="/clinic/settings" className="textlink">
                Clinic
              </Link>
              . Patients need them to reach you.
            </p>
          )}
        </section>
        <h2 className="mb-3">On your notice</h2>
        <NoticeForm initial={{ privacyContact: s.privacy_contact, recordsKept: s.records_kept, version: String(s.version) }} />
      </FormLayout>
    </>
  );
}
