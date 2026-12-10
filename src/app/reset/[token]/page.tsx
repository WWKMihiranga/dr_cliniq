import type { Metadata } from 'next';
import Link from 'next/link';
import { saveNewPassword } from '@/app/auth-actions';
import { ResetForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { findReset } from '@/server/auth/reset';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false } };

export default async function Page({ params }: PageProps<'/reset/[token]'>) {
  const { token } = await params;
  const found = await findReset(token);
  if (!found)
    return (
      <AuthFrame title="This link has ended" lead="It may have expired or been used already. Ask for a new one." photo wide>
        <Link href="/sign-in" className="btn btn-primary">
          Go to sign in
        </Link>
      </AuthFrame>
    );
  return (
    <AuthFrame title="Choose a new password" lead="Use it the next time you sign in." photo wide>
      <ResetForm action={saveNewPassword} token={token} email={found.email} />
    </AuthFrame>
  );
}
