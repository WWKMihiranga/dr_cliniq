import type { Metadata } from 'next';
import Link from 'next/link';
import { joinClinic } from '@/app/auth-actions';
import { JoinForm } from '@/components/auth/forms';
import { AuthFrame } from '@/components/auth/frame';
import { ROLE_LABEL } from '@/lib/roles';
import { findInvite } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Join your clinic', robots: { index: false } };

export default async function Page({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  const found = await findInvite(token);
  if (!found) {
    return (
      <AuthFrame title="This invitation has ended" lead="It may have expired or been used already. Ask your manager for a new link." photo wide>
        <Link href="/sign-in" className="btn btn-primary">
          Go to sign in
        </Link>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame
      title={`Join ${found.clinic_name}`}
      lead={`You were invited as ${ROLE_LABEL[found.role].toLowerCase()}.`}
      other={{ ask: 'Already joined?', label: 'Sign in', href: '/sign-in' }}
      photo
      wide
    >
      <JoinForm action={joinClinic} token={token} email={found.email} />
    </AuthFrame>
  );
}
