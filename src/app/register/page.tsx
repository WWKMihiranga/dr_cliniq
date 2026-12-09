import type { Metadata } from 'next';
import { register } from '@/app/auth-actions';
import { AuthFrame } from '@/components/auth/frame';
import { RegisterForm } from '@/components/auth/register-form';
import { mailReady } from '@/server/mail';

export const metadata: Metadata = { title: 'Register your clinic' };
// Whether email is set up is read on the server that runs, not where the app was built.
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <AuthFrame
      title="Register your clinic"
      lead="It takes about two minutes. We check every request before opening an account."
      other={{ ask: 'Already registered?', label: 'Sign in', href: '/sign-in' }}
      photo
      wide
    >
      <RegisterForm action={register} emailed={mailReady()} />
    </AuthFrame>
  );
}
