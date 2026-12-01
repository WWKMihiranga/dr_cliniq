import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { clinicSignOut, verifyClinic } from '@/app/auth-actions';
import { CodeForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { pendingClinicUser } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Enter your code' };

export default async function Page() {
  const user = await pendingClinicUser();
  if (!user) redirect('/sign-in');
  if (user.mfaState === 'DONE') redirect('/clinic');
  return (
    <AuthFrame title="Enter your code">
      <CodeForm action={verifyClinic} />
      <form action={clinicSignOut} className="mt-6">
        <button type="submit" className="textlink cursor-pointer">
          Use a different account
        </button>
      </form>
    </AuthFrame>
  );
}
