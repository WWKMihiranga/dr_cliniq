import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import { PatientForm } from '@/components/clinic/patient-form';
import { link, one, PageHead } from '@/components/ui/page';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { catalog } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Add patient' };

export default async function Page({ searchParams }: PageProps<'/clinic/patients/new'>) {
  await requireClinic('MANAGER', 'RECEPTIONIST');
  const query = await searchParams;
  const book = one(query.after) === 'book';
  const session = uuid.safeParse(one(query.session)).data;
  const typed = one(query.q) ?? '';
  const isPhone = /^[\d+\s()-]+$/.test(typed);
  return (
    <>
      <PageHead
        title="Add patient"
        back={book ? { href: link('/clinic/bookings/new', { session }), label: 'New booking' } : { href: '/clinic/patients', label: 'Patients' }}
      />
      <PatientForm
        formKey={randomUUID()}
        book={book}
        session={session}
        relationships={await catalog('relationship')}
        initial={typed ? { [isPhone ? 'phone' : 'fullName']: typed } : undefined}
      />
    </>
  );
}
