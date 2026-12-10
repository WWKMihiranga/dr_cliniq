import type { Metadata } from 'next';
import { DoctorForm } from '@/components/clinic/doctor-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { requireClinic } from '@/server/auth/session';
import { catalog } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Add doctor' };

export default async function Page() {
  await requireClinic('MANAGER');
  const [specializations, qualifications] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  return (
    <>
      <PageHead title="Add doctor" back={{ href: '/clinic/doctors', label: 'Doctors' }} />
      <FormLayout aside={<Help scope="MANAGER" slug="doctors" />}>
        <DoctorForm specializations={specializations} qualifications={qualifications} />
      </FormLayout>
    </>
  );
}
