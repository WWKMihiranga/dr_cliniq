'use client';
import Link from 'next/link';
import { AuthFrame } from '@/components/auth/frame';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <AuthFrame title="Something went wrong" lead="Nothing was lost. Please try again. If it keeps happening, tell your manager." photo wide>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <Link href="/" className="textlink">
          Go to home
        </Link>
      </div>
    </AuthFrame>
  );
}
