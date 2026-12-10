import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DoctorForm } from '@/components/clinic/doctor-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { showPhone } from '@/lib/phone';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { catalog, getDoctor } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Change doctor' };

export default async function Page({ params }: PageProps<'/clinic/doctors/[id]/edit'>) {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse((await params).id);
  const d = id.success ? await getDoctor(user, id.data) : undefined;
  if (!d) notFound();
  const [specializations, qualifications] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  return (
    <>
      <PageHead title="Change details" back={{ href: `/clinic/doctors/${d.id}`, label: d.display_name }} />
      <FormLayout aside={<Help scope="MANAGER" slug="doctors" />}>
        <DoctorForm
          specializations={specializations}
          qualifications={qualifications}
          initial={{
            id: d.id,
            version: String(d.version),
            fullName: d.full_name,
            displayName: d.display_name,
            councilNumber: d.council_number ?? '',
            checked: d.credential_review_status === 'VERIFIED' ? 'yes' : '',
            specializationId: d.specialization_id ?? '',
            qualificationId: d.qualification_id ?? '',
            contactNumber: showPhone(d.contact_number ?? ''),
            email: d.email ?? '',
          }}
        />
      </FormLayout>
    </>
  );
}
