import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sendAgain } from '@/app/clinic/queue-actions';
import { Act } from '@/components/ui/act';
import { Facts, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { SMS_EVENT, SMS_STATUS, SMS_WHY, smsStatus } from '@/lib/labels';
import { showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { open } from '@/server/auth/crypto';
import { requireClinic } from '@/server/auth/session';
import type { SmsStatus } from '@/server/db/types';
import { getMessage } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Message' };

export default async function Page({ params }: PageProps<'/clinic/messages/[id]'>) {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse((await params).id);
  const m = id.success ? await getMessage(user, id.data) : null;
  if (!m) notFound();
  const [tone, text] = smsStatus(m);
  // Only practice messages keep their words, so they can be checked before going live.
  const words = m.provider_name === 'practice' && m.payload_ciphertext ? (JSON.parse(open(m.payload_ciphertext)).message as string) : null;
  const again = ['FAILED', 'UNCERTAIN'].includes(m.status) && m.attempts < m.max_attempts && m.payload_ciphertext;
  return (
    <>
      <PageHead title={SMS_EVENT[m.event_type]} sub={m.full_name} back={{ href: '/clinic/messages', label: 'Messages' }}>
        {again ? (
          <Act action={sendAgain} hidden={{ id: m.id }} className="btn btn-primary">
            Send again
          </Act>
        ) : null}
      </PageHead>
      {words ? <blockquote className="panel mb-section p-pad break-words">{words}</blockquote> : null}
      <Facts
        items={[
          [
            'Status',
            <Status key="s" tone={tone}>
              {text}
            </Status>,
          ],
          ['Why', m.error_category && m.status !== 'SUBMITTED' ? (SMS_WHY[m.error_category] ?? 'There was a problem') : null],
          ['Answer', m.status === 'FAILED' ? m.error_message : null],
          [
            'Sent to',
            <span key="n" className="num">
              {m.recipient_masked}
            </span>,
          ],
          ['Tries', m.attempts ? `${m.attempts} of ${m.max_attempts}` : null],
          ['Cost', m.estimated_cost && Number(m.estimated_cost) > 0 ? `About LKR ${Number(m.estimated_cost).toFixed(2)}` : null],
          ['Made', showStamp(m.created_at)],
          [
            'Booking',
            m.appointment_id ? (
              <Link key="b" className="textlink" href={`/clinic/bookings/${m.appointment_id}`}>
                See booking
              </Link>
            ) : null,
          ],
          [
            'History',
            m.history.length
              ? m.history.map((h) => `${SMS_STATUS[h.reported_status as SmsStatus]?.[1] ?? h.reported_status}, ${showStamp(h.recorded_at)}`).join('\n')
              : null,
          ],
        ]}
      />
    </>
  );
}
