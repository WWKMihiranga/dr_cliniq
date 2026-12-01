import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { ClinicScene } from '@/components/landing/clinic-scene';
import { Splash } from '@/components/landing/splash';
import { LegalLinks } from '@/components/legal';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';
import { brand } from '@/config/brand';

const DAY = [
  ['Reception', 'Book by phone or at the counter. Each patient gets a number that is never used twice.'],
  ['Patients', 'Open a link to see who is being served and about how long is left. Nothing to install.'],
  ['Doctors', 'See who is next, write the note, sign the prescription.'],
  ['Cashier', 'The signed prescription arrives ready to bill. Take cash, card or bank transfer.'],
  ['Managers', 'See the day at a glance and close it knowing the totals are right.'],
] as const;

export default function Page() {
  return (
    <div className="bg-base-100">
      <Splash />
      <header className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-1 sm:gap-3">
          <ThemeToggle />
          <Link href="/sign-in" className="btn btn-plain">
            Sign in
          </Link>
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-x-8 gap-y-2 px-5 pt-6 pb-12 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-8 lg:pb-16">
          <div>
            <h1 className="text-[clamp(2.25rem,1.6rem+3vw,3.75rem)] leading-[1.05]">{brand.tagline}</h1>
            <p className="mt-5 max-w-[34rem] text-lg text-mute">
              Bookings, queue, consultation and billing in one place, made for clinics and dispensaries in Sri Lanka.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className="btn btn-primary nudge">
                Register your clinic <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
          <ClinicScene />
        </section>
        <section className="border-y border-base-300 bg-base-200">
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:py-20">
            <h2 className="text-2xl lg:text-3xl">One visit, from the first call to the receipt</h2>
            <dl className="rows">
              {DAY.map(([who, what]) => (
                <div key={who} className="grid gap-x-6 gap-y-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <dt className="text-lg font-bold">{who}</dt>
                  <dd className="text-mute">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-14 sm:px-8 lg:grid-cols-2 lg:gap-12 lg:py-20">
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl">
            <Image src="/img/care.jpg" alt="A carer holding a patient’s hand" fill sizes="(min-width: 64rem) 34rem, 100vw" className="object-cover" />
          </div>
          <div>
            <h2 className="text-2xl lg:text-3xl">Easy on the first day</h2>
            <p className="mt-4 max-w-[34rem] text-mute">
              Each person sees only the few things their job needs, in plain words. It works on the phone in your pocket, and every clinic’s records are kept
              apart from the others.
            </p>
            <Link href="/register" className="textlink mt-5 inline-block py-2">
              Register your clinic
            </Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-base-300">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-mute sm:px-8">
          <p>
            © {new Date().getFullYear()} {brand.company}
          </p>
          <div className="flex flex-wrap gap-x-5">
            <LegalLinks />
            <Link href="/sign-in" className="py-2 hover:underline">
              Clinic sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
