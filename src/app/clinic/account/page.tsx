import type { Metadata } from 'next';
import { enrolClinic } from '@/app/auth-actions';
import { changePassword, turnOffTwoStep } from '@/app/clinic/actions';
import { ChangePasswordForm } from '@/components/auth/forms';
import { TwoStepOff, TwoStepOn } from '@/components/clinic/two-step';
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
      <h1 className="mb-5">My account</h1>
      <dl className="panel rows">
        {[
          ['Name', user.name],
          ['Email', user.email],
          ['Job', ROLE_LABEL[user.role]],
          ['Clinic', user.clinicName],
        ].map(([k, v]) => (
          <div key={k} className="grid gap-x-4 px-5 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <dt className="text-mute">{k}</dt>
            <dd className="font-semibold break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <section className="panel mt-6 max-w-xl p-5">
        <h2>Password</h2>
        <ChangePasswordForm action={changePassword} />
      </section>
      <section className="panel mt-6 max-w-xl p-5">
        <h2>Two-step sign in</h2>
        {on ? <TwoStepOff action={turnOffTwoStep} /> : <TwoStepOn action={enrolClinic} setup={setup} />}
      </section>
    </>
  );
}
