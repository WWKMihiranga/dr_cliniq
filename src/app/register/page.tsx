import type { Metadata } from 'next';
import { register } from '@/app/auth-actions';
import { AuthFrame } from '@/components/auth/frame';
import { RegisterForm } from '@/components/auth/register-form';

export const metadata: Metadata = { title: 'Register your clinic' };

export default function Page() {
  return (
    <AuthFrame title="Register your clinic" lead="It takes about two minutes. We check every request before opening an account." photo>
      <RegisterForm action={register} />
    </AuthFrame>
  );
}
