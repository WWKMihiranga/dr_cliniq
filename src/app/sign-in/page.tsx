import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { clinicSignIn } from '@/app/auth-actions';
import { SignInForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { IDLE_MINUTES, pendingClinicUser } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Page({ searchParams }: PageProps<'/sign-in'>) {
  const user = await pendingClinicUser();
  if (user) redirect(user.mfaState === 'DONE' ? '/clinic' : '/verify');
  const query = await searchParams;
  const lead =
    query.joined === '1'
      ? 'Your account is ready. Sign in to start.'
      : query.changed === '1'
        ? 'Your new password is saved. Sign in with it.'
        : query.idle === '1'
          ? `You were signed out after ${IDLE_MINUTES.clinic} minutes with nothing done. Sign in again to carry on.`
          : 'Use your clinic email and password.';
  return (
    <AuthFrame title="Sign in" lead={lead} other={{ ask: 'New clinic?', label: 'Register', href: '/register' }} photo wide>
      <SignInForm action={clinicSignIn} forgot="/forgot" />
    </AuthFrame>
  );
}
