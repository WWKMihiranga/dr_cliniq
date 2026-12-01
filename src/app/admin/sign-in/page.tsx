import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { adminSignIn } from '@/app/auth-actions';
import { SignInForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { pendingAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Platform sign in', robots: { index: false } };

export default async function Page() {
  if (await pendingAdmin()) redirect('/admin/verify');
  return (
    <AuthFrame title="Platform sign in" lead="For platform staff only.">
      <SignInForm action={adminSignIn} />
    </AuthFrame>
  );
}
