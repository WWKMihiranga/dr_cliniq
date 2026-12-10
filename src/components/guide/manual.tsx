import { ArrowLeft, ArrowRight, ChevronRight, Printer } from 'lucide-react';
import Link from 'next/link';
import { brand } from '@/config/brand';
import { articleFor, articlesFor, GROUPS } from '@/lib/guide/manual';
import { sectionOf } from '@/lib/guide/tours';
import type { Article } from '@/lib/guide/types';
import type { GuideScope } from '@/server/db/types';
import { Filters, SearchInput } from '../ui/filters';
import { Empty, FormLayout, PageHead } from '../ui/page';
import { ShowMe, TourButton } from './guide';
import { Pip } from './pip';

/*
 * The manual, read on screen and printed. Plain server pages: the words are in the page itself, so it opens fast
 * on a weak connection and works with search in the address like every other list.
 */

const words = (a: Article) => [a.title, a.lead, ...(a.steps ?? []).flat(), ...(a.notes ?? [])].join(' ').toLowerCase();

/** Every word typed must appear somewhere in the article, in any order. */
export function search(scope: GuideScope, q: string | undefined) {
  const all = articlesFor(scope);
  const terms = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return terms.length ? all.filter((a) => terms.every((t) => words(a).includes(t))) : all;
}

export function ManualIndex({ scope, base, booklet, q }: { scope: GuideScope; base: string; booklet: string; q?: string }) {
  const found = search(scope, q);
  return (
    <>
      <PageHead title="Guide" sub={`How ${brand.name} works, step by step.`}>
        <a href={booklet} target="_blank" rel="noreferrer" className="btn btn-plain">
          <Printer className="size-4" aria-hidden /> Print
        </a>
        <TourButton />
      </PageHead>
      <Filters action={base}>
        <SearchInput label="Search the guide" value={q} />
      </Filters>
      {found.length ? (
        GROUPS.map((g) => {
          const list = found.filter((a) => a.group === g);
          return list.length ? (
            <section key={g} className="mb-section">
              <h2 className="mb-3">{g}</h2>
              <ul className="panel rows">
                {list.map((a) => (
                  <li key={a.slug}>
                    <Link href={`${base}/${a.slug}`} className="nudge flex items-center gap-4 px-5 py-3.5 hover:bg-base-200">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{a.title}</span>
                        <span className="block truncate text-sm text-mute">{a.lead}</span>
                      </span>
                      <ChevronRight className="size-4 flex-none text-mute" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null;
        })
      ) : (
        <Empty>
          <Pip pose="point" className="mx-auto mb-2 size-14" />
          Nothing matches that. Try one word, such as bill, queue or password.
        </Empty>
      )}
    </>
  );
}

function Steps({ a }: { a: Article }) {
  return (
    <>
      {a.steps?.length ? (
        <ol className="guide-steps">
          {a.steps.map(([act, more]) => (
            <li key={act}>
              <b>{act}</b> {more}
            </li>
          ))}
        </ol>
      ) : null}
      {a.notes?.length ? (
        <div className="guide-notes">
          <h3>Good to know</h3>
          <ul>
            {a.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

/** Beside an article: the other pages in the same part of the guide, and the printed booklet. */
function Part({ scope, base, a }: { scope: GuideScope; base: string; a: Article }) {
  const list = articlesFor(scope).filter((x) => x.group === a.group);
  return (
    <nav aria-label={`More in ${a.group}`} className="panel p-pad">
      <p className="mb-2 text-sm text-mute">More in {a.group}</p>
      <ul className="grid gap-0.5">
        {list.map((x) => (
          <li key={x.slug}>
            <Link
              href={`${base}/${x.slug}`}
              aria-current={x.slug === a.slug ? 'page' : undefined}
              className={`-mx-2 flex min-h-11 items-center rounded-lg px-2 text-sm hover:bg-base-200 ${x.slug === a.slug ? 'bg-base-200 font-semibold' : ''}`}
            >
              {x.title}
            </Link>
          </li>
        ))}
      </ul>
      <a href={scope === 'ADMIN' ? '/admin/booklet' : '/print/guide'} target="_blank" rel="noreferrer" className="btn btn-plain mt-4 w-full">
        <Printer className="size-4" aria-hidden /> Print the guide
      </a>
    </nav>
  );
}

export function ManualArticle({ scope, base, a }: { scope: GuideScope; base: string; a: Article }) {
  const list = articlesFor(scope);
  const at = list.findIndex((x) => x.slug === a.slug);
  const before = list[at - 1];
  const after = list[at + 1];
  const tour = a.tour && sectionOf(scope, a.tour) ? a.tour : null;
  return (
    <article>
      <PageHead title={a.title} sub={a.group} back={{ href: base, label: 'Guide' }}>
        {tour ? <ShowMe section={tour} /> : null}
      </PageHead>
      <FormLayout aside={<Part scope={scope} base={base} a={a} />}>
        <p className="mb-6 text-lg">{a.lead}</p>
        <Steps a={a} />
        <nav aria-label="More of the guide" className="mt-section grid gap-3 sm:grid-cols-2">
          {before ? (
            <Link href={`${base}/${before.slug}`} className="panel nudge flex items-center gap-3 px-5 py-3.5 hover:bg-base-200">
              <ArrowLeft className="size-4 flex-none text-mute" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm text-mute">Before</span>
                <span className="block font-semibold">{before.title}</span>
              </span>
            </Link>
          ) : (
            <span className="max-sm:hidden" />
          )}
          {after ? (
            <Link href={`${base}/${after.slug}`} className="panel nudge flex items-center justify-end gap-3 px-5 py-3.5 text-end hover:bg-base-200">
              <span className="min-w-0">
                <span className="block text-sm text-mute">Next</span>
                <span className="block font-semibold">{after.title}</span>
              </span>
              <ArrowRight className="size-4 flex-none text-mute" aria-hidden />
            </Link>
          ) : null}
        </nav>
      </FormLayout>
    </article>
  );
}

/** Beside a form: the first steps from the manual page about it, with the way to the whole page and to Pip. */
export function Help({ scope, slug }: { scope: GuideScope; slug: string }) {
  const a = articleFor(scope, slug);
  if (!a) return null;
  const base = scope === 'ADMIN' ? '/admin/guide' : '/clinic/guide';
  const tour = a.tour && sectionOf(scope, a.tour) ? a.tour : null;
  return (
    <section className="panel p-pad" aria-labelledby={`help-${a.slug}`}>
      <div className="mb-4 flex items-center gap-3">
        <Pip pose="point" className="size-11 flex-none" />
        <div className="min-w-0">
          <p className="text-sm text-mute">Good to know</p>
          <h2 id={`help-${a.slug}`} className="text-base leading-snug">
            {a.title}
          </h2>
        </div>
      </div>
      {a.steps?.length ? (
        <ol className="guide-steps text-sm">
          {a.steps.slice(0, 3).map(([act, more]) => (
            <li key={act}>
              <b>{act}</b> {more}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm">{a.lead}</p>
      )}
      <div className="mt-5 grid gap-2">
        {tour ? <ShowMe section={tour} /> : null}
        <Link href={`${base}/${a.slug}`} className="nudge inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold textlink">
          Read the whole guide <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const JOB: Record<GuideScope, string> = {
  ADMIN: 'Platform admin',
  MANAGER: 'Manager',
  DOCTOR: 'Doctor',
  CASHIER: 'Cashier',
  RECEPTIONIST: 'Receptionist',
};

/** The whole manual for one job, on A4. */
export function Booklet({ scope, place }: { scope: GuideScope; place: string }) {
  const list = articlesFor(scope);
  return (
    <>
      <header className="border-b-2 border-black pb-3">
        <p className="text-lg font-bold break-words print:text-base">{place}</p>
        <h1 className="mt-1 text-3xl print:text-2xl">{brand.name} guide</h1>
        <p className="mt-1">For: {JOB[scope]}</p>
      </header>
      <ol className="mt-4 gap-8 text-sm sm:columns-2 print:columns-2">
        {list.map((a, n) => (
          <li key={a.slug}>
            {n + 1}. {a.title}
          </li>
        ))}
      </ol>
      {list.map((a, n) => (
        <section key={a.slug} className="booklet-part mt-6 border-t border-black pt-4">
          <h2 className="text-xl">
            {n + 1}. {a.title}
          </h2>
          <p className="mt-1 mb-3">{a.lead}</p>
          <Steps a={a} />
        </section>
      ))}
      <p className="mt-6 border-t border-black pt-3 text-sm">
        Take any part of the tour again from Ask Pip in {brand.name}. {brand.company}.
      </p>
    </>
  );
}
