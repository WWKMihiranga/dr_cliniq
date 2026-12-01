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
  const joined = (await searchParams).joined === '1';
  return (
    <AuthFrame title="Sign in" lead={joined ? 'Your account is ready. Sign in to start.' : 'Use your clinic email and password.'} photo>
      <SignInForm action={clinicSignIn} />
      <p className="mt-8 text-mute">
        New clinic?{' '}
        <Link href="/register" className="textlink">
          Register here
        </Link>
      </p>
    </AuthFrame>
  );
}
