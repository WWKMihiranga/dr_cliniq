import type { Metadata } from 'next';
import { enrolClinic } from '@/app/auth-actions';
import { changePassword, turnOffTwoStep } from '@/app/clinic/actions';
import { ChangePasswordForm } from '@/components/auth/forms';
import { TwoStepOff, TwoStepOn } from '@/components/clinic/two-step';
import { Facts } from '@/components/ui/page';
import { ROLE_LABEL } from '@/lib/roles';
import { enrolment, mfaEnabled } from '@/server/auth/mfa';
import { requireClinic } from '@/server/auth/session';

export const metadata: Metadata = { title: 'My account' };

export default async function Page({ searchParams }: PageProps<'/clinic/account'>) {
  const user = await requireClinic();
  const on = await mfaEnabled(user.userId);
  const setup = !on && (await searchParams).setup === '1' ? await enrolment(user.userId, user.email) : null;
  return (
    <>
      <h1 className="mb-6">My account</h1>
      <div data-tour="account-facts">
        <Facts
          items={[
            ['Name', user.name],
            ['Email', user.email],
            ['Job', ROLE_LABEL[user.role]],
            ['Clinic', user.clinicName],
          ]}
        />
      </div>
      <div className="mt-section grid items-start gap-6 lg:grid-cols-2">
        <section className="panel p-pad" data-tour="password">
          <h2>Password</h2>
          <ChangePasswordForm action={changePassword} />
        </section>
        <section className="panel p-pad" data-tour="two-step">
          <h2>Two-step sign in</h2>
          {on && user.role === 'MANAGER' ? (
            <p className="mt-1 text-mute">On. Managers keep it on. If you lose your phone, use a recovery code, or contact support.</p>
          ) : on ? (
            <TwoStepOff action={turnOffTwoStep} />
          ) : (
            <TwoStepOn action={enrolClinic} setup={setup} />
          )}
        </section>
      </div>
    </>
  );
}
