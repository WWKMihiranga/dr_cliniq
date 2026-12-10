import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARTICLES, articlesFor } from '@/lib/guide/manual';
import { TOURS } from '@/lib/guide/tours';
import type { GuideScope } from '@/server/db/types';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
  });
const source = walk('src')
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

/** Every name the screens mark for Pip: data-tour="x", a shared component's tour="x", and the booking page's parts. */
const marks = new Set<string>();
for (const [, name = ''] of source.matchAll(/(?:data-tour|\btour)="([\w-]+)"/g)) marks.add(name);
for (const [, list = ''] of source.matchAll(/const PARTS = \[([^\]]+)\]/g)) for (const [, name = ''] of list.matchAll(/'([\w-]+)'/g)) marks.add(name);
// Menu items are marked nav-<last part of their address>.
for (const [, last = ''] of source.matchAll(/href: '\/(?:clinic|admin)\/([\w-]+)'/g)) marks.add(`nav-${last}`);

const SCOPES = Object.keys(TOURS) as GuideScope[];
const names = (t: string | string[] | undefined) => ([] as string[]).concat(t ?? []);

describe('Pip’s tours', () => {
  it('point only at things the screens really mark, so a changed screen cannot silently break a tour', () => {
    const missing = SCOPES.flatMap((scope) =>
      TOURS[scope].flatMap((s) =>
        s.steps.flatMap((step) => [...names(step.target), ...names(step.follow?.target)].filter((n) => !marks.has(n)).map((n) => `${scope} ${s.id}: ${n}`)),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('give every job its own tour, starting with Getting around', () => {
    for (const scope of SCOPES) {
      expect(TOURS[scope][0]?.id).toBe('around');
      const ids = TOURS[scope].map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('only open pages inside their own portal', () => {
    for (const scope of SCOPES)
      for (const s of TOURS[scope])
        for (const step of s.steps) if (step.page) expect(step.page.startsWith(scope === 'ADMIN' ? '/admin/' : '/clinic')).toBe(true);
  });
});

describe('the manual', () => {
  it('has a page for every tour section, written for the same job', () => {
    for (const scope of SCOPES)
      for (const s of TOURS[scope]) {
        expect(s.article, `${scope} ${s.id}`).toBeTruthy();
        expect(
          articlesFor(scope).map((a) => a.slug),
          `${scope} ${s.id}`,
        ).toContain(s.article);
      }
  });

  it('only offers "Show me with Pip" for a section that job has', () => {
    for (const a of ARTICLES)
      if (a.tour) for (const scope of a.for) if (!TOURS[scope].some((s) => s.id === a.tour)) expect.fail(`${a.slug} offers ${a.tour} to ${scope}`);
  });

  it('has unique addresses and something for every job', () => {
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
    for (const a of ARTICLES) expect(a.slug).toMatch(/^[a-z-]+$/);
    for (const scope of SCOPES) expect(articlesFor(scope).length).toBeGreaterThan(2);
  });
});
