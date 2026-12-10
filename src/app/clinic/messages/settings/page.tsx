import type { Metadata } from 'next';
import { SmsSettingsForm } from '@/components/clinic/sms-settings';
import { Help } from '@/components/guide/manual';
import { FormLayout, PageHead } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { requireClinic } from '@/server/auth/session';
import { db } from '@/server/db';
import { readGateway } from '@/server/sms/gateway';
import { readSettings } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Message settings' };
const on = (v: boolean) => (v ? 'on' : '');

export default async function Page() {
  const user = await requireClinic('MANAGER');
  const [s, gateway, tenant] = await Promise.all([
    readSettings(user),
    readGateway(),
    db().selectFrom('tenants').select('sms_enabled').where('id', '=', user.tenantId).executeTakeFirstOrThrow(),
  ]);
  const note = !tenant.sms_enabled
    ? 'SMS is not switched on for your clinic yet. Contact support to turn it on.'
    : gateway.mode === 'PRACTICE'
      ? 'Practice mode: messages are made but not sent to anyone.'
      : gateway.ready
        ? null
        : 'SMS is not available at the moment.';
  return (
    <>
      <PageHead title="Messages" sub="SMS sent to patients" />
      <Tabs
        label="Messages"
        items={[
          { href: '/clinic/messages', text: 'History', active: false },
          { href: '/clinic/messages/settings', text: 'Settings', active: true },
        ]}
      />
      <FormLayout aside={<Help scope="MANAGER" slug="messages" />}>
        {note ? <p className="mb-6 border-s-4 border-accent ps-3">{note}</p> : null}
        <SmsSettingsForm
          initial={{
            enabled: on(s.enabled),
            booking: on(s.booking_confirmation_enabled),
            cancellation: on(s.cancellation_enabled),
            move: on(s.reschedule_enabled),
            turn: on(s.approaching_turn_enabled),
            delay: on(s.delay_alert_enabled),
            threshold: String(s.approaching_threshold),
          }}
        />
      </FormLayout>
    </>
  );
}
