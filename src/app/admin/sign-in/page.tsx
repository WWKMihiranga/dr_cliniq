import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { adminSignIn } from '@/app/auth-actions';
import { SignInForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { IDLE_MINUTES, pendingAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Platform sign in', robots: { index: false } };

export default async function Page({ searchParams }: PageProps<'/admin/sign-in'>) {
  if (await pendingAdmin()) redirect('/admin/verify');
  const idle = (await searchParams).idle === '1';
  return (
    <AuthFrame
      title="Platform sign in"
      lead={idle ? `You were signed out after ${IDLE_MINUTES.admin} minutes with nothing done. Sign in again to carry on.` : 'For platform staff only.'}
      photo
      wide
    >
      <SignInForm action={adminSignIn} />
    </AuthFrame>
  );
}
