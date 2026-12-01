import Link from 'next/link';
import { AuthFrame } from '@/components/auth/frame';

export default function NotFound() {
  return (
    <AuthFrame title="We could not find that page" lead="The link may be old or mistyped.">
      <Link href="/" className="btn btn-primary">
        Go to home
      </Link>
    </AuthFrame>
  );
}
