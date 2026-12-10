import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SessionForm } from '@/components/clinic/session-forms';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { showDay, timeInput } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { getSession } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'Change session' };

export default async function Page({ params }: PageProps<'/clinic/sessions/[id]/edit'>) {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse((await params).id);
  const s = id.success ? await getSession(user, id.data) : undefined;
  if (!s) notFound();
  return (
    <>
      <PageHead title="Change session" sub={s.display_name} back={{ href: `/clinic/sessions/${s.id}`, label: showDay(s.local_date) }} />
      <FormLayout aside={<Help scope="MANAGER" slug="run-the-queue" />}>
        <SessionForm
          editing
          initial={{
            id: s.id,
            version: String(s.version),
            date: s.local_date,
            startTime: timeInput(s.start_at),
            endTime: timeInput(s.end_at),
            capacity: String(s.capacity),
            minutesEach: String(s.expected_duration_minutes),
            location: s.location ?? '',
            notes: s.internal_notes ?? '',
          }}
        />
      </FormLayout>
    </>
  );
}
