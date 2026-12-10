import type { Metadata } from 'next';
import { SessionForm } from '@/components/clinic/session-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, one, PageHead } from '@/components/ui/page';
import { isDate, today } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { listDoctors } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Add session' };

export default async function Page({ searchParams }: PageProps<'/clinic/sessions/new'>) {
  const user = await requireClinic('MANAGER');
  const query = await searchParams;
  const asked = one(query.date);
  const doctors = await listDoctors(user, { active: true });
  return (
    <>
      <PageHead
        title="Add session"
        sub="For one day only. Regular hours are easier as a weekly schedule on the doctor’s page."
        back={{ href: '/clinic/sessions', label: 'Sessions' }}
      />
      <FormLayout aside={<Help scope="MANAGER" slug="doctors" />}>
        <SessionForm
          doctors={doctors.map((d) => ({ value: d.id, label: d.display_name }))}
          initial={{
            doctorId: one(query.doctor) ?? (doctors.length === 1 ? (doctors[0]?.id ?? '') : ''),
            date: isDate(asked) ? asked : today(),
            startTime: '',
            endTime: '',
            capacity: '20',
            minutesEach: '10',
          }}
        />
      </FormLayout>
    </>
  );
}
