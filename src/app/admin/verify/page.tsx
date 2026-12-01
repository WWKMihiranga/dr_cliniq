import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { adminSignOut, enrolAdmin, verifyAdmin } from '@/app/auth-actions';
import { CodeForm, EnrolForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { enrolment, mfaEnabled } from '@/server/auth/mfa';
import { pendingAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: 'Two-step sign in', robots: { index: false } };

export default async function Page() {
  const admin = await pendingAdmin();
  if (!admin) redirect('/admin/sign-in');
  if (admin.mfaState === 'DONE') redirect('/admin/clinics');
  const setup = admin.mfaState === 'ENROLL' && !(await mfaEnabled(admin.userId)) ? await enrolment(admin.userId, admin.email) : null;
  return (
    <AuthFrame
      title={setup ? 'Set up two-step sign in' : 'Enter your code'}
      lead={setup ? 'Platform accounts need a second step on every sign in.' : undefined}
    >
      {setup ? <EnrolForm action={enrolAdmin} qr={setup.qr} secret={setup.secret} next="/admin/clinics" /> : <CodeForm action={verifyAdmin} />}
      <form action={adminSignOut} className="mt-6">
        <button type="submit" className="textlink cursor-pointer">
          Use a different account
        </button>
      </form>
    </AuthFrame>
  );
}
