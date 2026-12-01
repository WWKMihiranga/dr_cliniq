import type { Metadata } from 'next';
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
      <AuthFrame title="This link has ended" lead="It may have expired or been used already. Ask for a new one.">
        <span />
      </AuthFrame>
    );
  return (
    <AuthFrame title="Choose a new password" lead={found.email}>
      <ResetForm action={saveNewPassword} token={token} email={found.email} />
    </AuthFrame>
  );
}
