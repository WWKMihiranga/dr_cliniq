import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { clinicSignIn } from '@/app/auth-actions';
import { SignInForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { pendingClinicUser } from '@/server/auth/session';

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
        : 'Use your clinic email and password.';
  return (
    <AuthFrame title="Sign in" lead={lead} photo>
      <SignInForm action={clinicSignIn} />
      <p className="mt-4">
        <Link href="/forgot" className="textlink inline-block py-2">
          Forgot your password?
        </Link>
      </p>
      <p className="mt-5 text-mute">
        New clinic?{' '}
        <Link href="/register" className="textlink">
          Register here
        </Link>
      </p>
    </AuthFrame>
  );
}
