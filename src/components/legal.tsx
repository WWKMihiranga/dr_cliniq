import Link from 'next/link';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';
import { brand } from '@/config/brand';
import { legal, legalReady } from '@/config/legal';
import { showDay } from '@/lib/time';

export type Section = { id: string; title: string; body: React.ReactNode };
const TBA = 'to be added before launch';

export function LegalPage({ title, lead, sections, other }: { title: string; lead: string; sections: Section[]; other: { href: string; label: string } }) {
  return (
    <div className="min-h-dvh bg-base-100">
      <header className="mx-auto flex h-18 max-w-3xl items-center justify-between px-5 sm:px-8">
        <Link href="/" aria-label="Home">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-6 pb-16 sm:px-8">
        <h1>{title}</h1>
        <p className="mt-2 text-mute">
          {brand.company}. Last changed {showDay(legal.version)}.
        </p>
        {legalReady() ? null : (
          <p role="note" className="mt-6 border-s-4 border-accent ps-4">
            This is a draft. It has not been approved by a lawyer and some details are still to be added.
          </p>
        )}
        <p className="mt-6 text-lg">{lead}</p>
        <nav aria-label="On this page" className="mt-8 border-y border-base-300 py-4">
          <ol className="grid gap-x-8 sm:grid-cols-2">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-block min-h-11 content-center hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-6 [&_li]:mt-2 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:ps-5">
            <h2 className="text-xl">{s.title}</h2>
            {s.body}
          </section>
        ))}
        <p className="mt-12 border-t border-base-300 pt-5">
          <Link href={other.href} className="textlink inline-block py-2">
            {other.label}
          </Link>
        </p>
      </main>
    </div>
  );
}

export function Contact() {
  return (
    <ul>
      <li>
        {brand.company}
        {legal.registrationNo ? `, registration number ${legal.registrationNo}` : ''}
      </li>
      <li>
        Email:{' '}
        {legal.email ? (
          <a className="textlink" href={`mailto:${legal.email}`}>
            {legal.email}
          </a>
        ) : (
          TBA
        )}
      </li>
      <li>Phone: {legal.phone || TBA}</li>
      <li>Address: {legal.address || TBA}</li>
    </ul>
  );
}

export function Helpers() {
  return (
    <>
      <p>
        The live service and its backups are kept in {legal.dataKeptIn || `a country that is ${TBA}`}. These companies help run it, and each may use the data
        only for its own part:
      </p>
      <ul>
        {legal.helpers.length ? (
          legal.helpers.map((h) => (
            <li key={h.name}>
              {h.name} ({h.country}): {h.does}
            </li>
          ))
        ) : (
          <li>Hosting, SMS and email companies: {TBA}</li>
        )}
      </ul>
    </>
  );
}

/** The two links, wherever a person is about to give their details. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex flex-wrap gap-x-5 ${className}`}>
      <Link href="/privacy" className="py-2 hover:underline">
        Privacy
      </Link>
      <Link href="/terms" className="py-2 hover:underline">
        Terms
      </Link>
    </span>
  );
}
