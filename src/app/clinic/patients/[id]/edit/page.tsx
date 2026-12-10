import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PatientForm } from '@/components/clinic/patient-form';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { showPhone } from '@/lib/phone';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { catalog } from '@/server/clinic/doctors';
import { getPatient } from '@/server/clinic/patients';

export const metadata: Metadata = { title: 'Change patient' };

export default async function Page({ params }: PageProps<'/clinic/patients/[id]/edit'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const id = uuid.safeParse((await params).id);
  const p = id.success ? await getPatient(user, id.data) : null;
  if (!p) notFound();
  const guardian = p.contacts.find((c) => c.contact_type === 'GUARDIAN_MOBILE');
  const own = p.contacts.filter((c) => c !== guardian);
  return (
    <>
      <PageHead title="Change details" sub={p.patient_number} back={{ href: `/clinic/patients/${p.id}`, label: p.full_name }} />
      <FormLayout aside={<Help scope={user.role} slug="patients" />}>
        <PatientForm
          editing
          relationships={await catalog('relationship')}
          initial={{
            id: p.id,
            version: String(p.version),
            fullName: p.full_name,
            preferredName: p.preferred_name ?? '',
            dateOfBirth: p.date_of_birth ?? '',
            age: p.approximate_age_years === null ? '' : String(p.approximate_age_years),
            sex: p.sex ?? '',
            address: p.address ?? '',
            phone: showPhone(own[0]?.normalized_value ?? ''),
            phone2: showPhone(own[1]?.normalized_value ?? ''),
            guardianName: guardian?.contact_person_name ?? '',
            guardianRelationship: guardian?.relationship ?? '',
            guardianPhone: showPhone(guardian?.normalized_value ?? ''),
            noPhoneReason: p.contact_exception_reason ?? '',
          }}
        />
      </FormLayout>
    </>
  );
}
