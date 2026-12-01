import type { Metadata } from 'next';
import Link from 'next/link';
import { askForLink } from '@/app/auth-actions';
import { ForgotForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { mailReady } from '@/server/mail';

export const metadata: Metadata = { title: 'Forgot password' };
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <AuthFrame
      title="Forgot your password?"
      lead={
        mailReady() ? 'Type your email. We send a link to choose a new one.' : 'Ask your manager for a new password link. They make it on their Staff page.'
      }
      photo
    >
      {mailReady() ? <ForgotForm action={askForLink} /> : <p className="text-mute">Managers: please contact support, and they will send you a link.</p>}
      <p className="mt-8">
        <Link href="/sign-in" className="textlink">
          Back to sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
