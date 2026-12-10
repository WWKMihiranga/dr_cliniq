import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthFrame } from '@/components/auth/frame';

export const metadata: Metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <AuthFrame title="We could not find that page" lead="The link may be old or mistyped." photo wide>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link href="/" className="btn btn-primary">
          Go to home
        </Link>
        <Link href="/sign-in" className="textlink">
          Sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
