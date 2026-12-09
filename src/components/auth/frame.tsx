import Image from 'next/image';
import Link from 'next/link';
import { LegalLinks } from '@/components/legal';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';

export function AuthFrame({ title, lead, photo, children }: { title: string; lead?: string; photo?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-h-dvh bg-base-100 ${photo ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
      <div className="flex min-h-dvh flex-col">
        <header className="flex h-16 items-center justify-between px-gutter">
          <Link href="/" aria-label="Home">
            <Logo />
          </Link>
          <ThemeToggle />
        </header>
        <main className="mx-auto w-full max-w-md flex-1 px-gutter pt-6 pb-14 sm:box-content sm:pt-[8vh]">
          <h1>{title}</h1>
          {lead ? <p className="mt-2 text-mute">{lead}</p> : null}
          <div className="mt-6">{children}</div>
        </main>
        <footer className="px-5 pb-6 text-center text-sm text-mute">
          <LegalLinks />
        </footer>
      </div>
      {photo ? (
        <div className="sticky top-0 hidden h-dvh border-s border-base-300 bg-base-200 lg:block">
          {/* The picture fills a positioned box; a sticky parent alone is not one. */}
          <div className="relative size-full">
            <Image src="/img/clinic.webp" alt="" fill sizes="50vw" className="object-contain p-10" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
