import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ScheduleForm } from '@/components/clinic/doctor-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { getDoctor } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Weekly schedule' };

export default async function Page({ params }: PageProps<'/clinic/doctors/[id]/schedule'>) {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse((await params).id);
  const d = id.success ? await getDoctor(user, id.data) : undefined;
  if (!d) notFound();
  return (
    <>
      <PageHead
        title="Weekly schedule"
        sub="Choose the days that share the same hours. You can add another schedule for other hours."
        back={{ href: `/clinic/doctors/${d.id}`, label: d.display_name }}
      />
      <FormLayout aside={<Help scope="MANAGER" slug="doctors" />}>
        <ScheduleForm doctorId={d.id} today={today()} />
      </FormLayout>
    </>
  );
}
