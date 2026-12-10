import Link from 'next/link';
import { Status } from '@/components/ui/status';
import { SMS_EVENT, SMS_WHY, smsStatus } from '@/lib/labels';
import { showStamp } from '@/lib/time';
import type { SmsEvent } from '@/server/db/clinic-types';
import type { SmsStatus } from '@/server/db/types';

type Row = {
  id: string;
  event_type: SmsEvent;
  recipient_masked: string;
  status: SmsStatus;
  provider_name: string | null;
  error_category: string | null;
  created_at: Date;
};

export function MessageList({ rows, open }: { rows: Row[]; open?: boolean }) {
  return (
    <ul className="panel rows">
      {rows.map((m) => {
        const [tone, text] = smsStatus(m);
        const body = (
          <>
            <span className="min-w-0">
              <span className="block font-semibold">{SMS_EVENT[m.event_type]}</span>
              <span className="num block text-sm text-mute">
                {m.recipient_masked}, {showStamp(m.created_at)}
              </span>
              {m.error_category && m.status !== 'SUBMITTED' ? (
                <span className="block text-sm text-mute">{SMS_WHY[m.error_category] ?? 'There was a problem'}</span>
              ) : null}
            </span>
            <Status tone={tone}>{text}</Status>
          </>
        );
        const look = 'grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center';
        return (
          <li key={m.id}>
            {open ? (
              <Link href={`/clinic/messages/${m.id}`} className={`${look} hover:bg-base-200`}>
                {body}
              </Link>
            ) : (
              <div className={look}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Totals({
  t,
  inside,
}: {
  t: { total: number; sent: number; practice: number; problems: number; notSent: number; cost: string };
  /** Inside a card of its own: two by two, no panel of its own. */
  inside?: boolean;
}) {
  return (
    <dl className={inside ? 'grid grid-cols-2 border-t border-base-300' : 'panel mb-section grid grid-cols-2 sm:grid-cols-4'}>
      {(
        [['Sent', t.sent], ['Problems', t.problems], ['Not sent', t.notSent], t.practice && !t.sent ? ['Practice', t.practice] : ['About LKR', t.cost]] as const
      ).map(([k, v]) => (
        <div key={k} className={inside ? 'py-3' : 'px-5 py-4'}>
          <dt className="text-sm text-mute">{k}</dt>
          <dd className="num text-2xl font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
