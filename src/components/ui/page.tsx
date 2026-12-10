import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export function PageHead({
  title,
  sub,
  back,
  children,
}: {
  title: string;
  sub?: React.ReactNode;
  back?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="mb-6">
      {back ? (
        <Link href={back.href} className="-ms-1 mb-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-mute hover:text-base-content">
          <ArrowLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      ) : null}
      {/* Buttons line up with the title, not with the middle of the title and the line under it. */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="break-words">{title}</h1>
          {sub ? <p className="mt-1 text-mute">{sub}</p> : null}
        </div>
        {children ? <div className="flex flex-wrap gap-3">{children}</div> : null}
      </div>
    </header>
  );
}

export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="panel rows">
      {items.map(([k, v]) =>
        v ? (
          <div key={k} className="grid gap-x-4 px-5 py-3.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-mute">{k}</dt>
            <dd className="font-semibold break-words whitespace-pre-line">{v}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

/**
 * A form page: the form, and beside it on a laptop or larger a help card, so the page reaches the same right edge as
 * every list. Below that size the help card follows the form. Forms here drop their own reading-width limit.
 */
export function FormLayout({ aside, children }: { aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-section lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="min-w-0 [&_.max-w-2xl]:max-w-none">{children}</div>
      {aside ? <aside className="lg:sticky lg:top-24">{aside}</aside> : null}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="panel p-8 text-center text-mute">{children}</div>;
}

/** Good news after an action, or (warn) something to know before going on. A warning is already there when the page opens, so it is not announced. */
export function Notice({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return (
    <p role={warn ? undefined : 'status'} className={`mb-6 border-s-4 ps-3 ${warn ? 'border-warning' : 'border-success'}`}>
      {children}
    </p>
  );
}

/** Doctors only: shown until the manager marks their papers checked, so signing is never a surprise. */
export const PAPERS = 'Your manager has not checked your papers yet. You can write notes, but you cannot sign them until they do.';

export type Query = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
export function link(path: string, query: Record<string, string | number | undefined>) {
  const q = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]])));
  return q.size ? `${path}?${q}` : path;
}

/** One page of a list already in hand, so totals and checks still see every row. Out-of-range pages land on the nearest real one. */
export function pageOf<T>(rows: T[], asked: string | undefined, size: number) {
  const last = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(last, Math.max(1, Math.floor(Number(asked)) || 1));
  return { items: rows.slice((page - 1) * size, page * size), page, total: rows.length };
}

export function Pager({
  path,
  query,
  page,
  total,
  size,
}: {
  path: string;
  query: Record<string, string | undefined>;
  page: number;
  total: number;
  size: number;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  if (last === 1) return null;
  return (
    <nav aria-label="Pages" className="mt-5 flex items-center justify-between gap-4">
      {page > 1 ? (
        <Link className="btn btn-plain" href={link(path, { ...query, page: page - 1 })}>
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Link>
      ) : (
        <span />
      )}
      <span className="num text-sm text-mute">
        Page {page} of {last}
      </span>
      {page < last ? (
        <Link className="btn btn-plain" href={link(path, { ...query, page: page + 1 })}>
          Next <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
