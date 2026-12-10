import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { clinicSignOut, enrolClinic, verifyClinic } from '@/app/auth-actions';
import { CodeForm, EnrolForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { enrolment, mfaEnabled } from '@/server/auth/mfa';
import { pendingClinicUser } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Enter your code' };

export default async function Page() {
  const user = await pendingClinicUser();
  if (!user) redirect('/sign-in');
  if (user.mfaState === 'DONE') redirect('/clinic');
  const setup = user.mfaState === 'ENROLL' && !(await mfaEnabled(user.userId)) ? await enrolment(user.userId, user.email) : null;
  return (
    <AuthFrame
      title={setup ? 'Set up two-step sign in' : 'Enter your code'}
      lead={
        setup
          ? 'Managers can see everything in the clinic, so their accounts need a second step on every sign in.'
          : 'Open your authenticator app and type the 6 digits it shows.'
      }
      photo
      wide
    >
      {setup ? <EnrolForm action={enrolClinic} qr={setup.qr} secret={setup.secret} next="/clinic" /> : <CodeForm action={verifyClinic} />}
      <form action={clinicSignOut} className="mt-4 text-center text-mute">
        Not you?{' '}
        <button type="submit" className="textlink inline-block cursor-pointer py-2">
          Use a different account
        </button>
      </form>
    </AuthFrame>
  );
}
