import Link from 'next/link';
import { Pip } from '@/components/guide/pip';
import { brand } from '@/config/brand';
import { LostTitle } from './lost-title';

/** "Not found" inside a portal: the sidebar and top bar stay, so nobody feels thrown out of the system. */
export function Lost({ home, guide }: { home: string; guide: string }) {
  return (
    <section className="panel mx-auto mt-4 grid max-w-xl justify-items-center gap-5 px-6 py-10 text-center sm:px-10">
      <LostTitle text={`Not found | ${brand.name}`} />
      <Pip pose="point" className="size-20" />
      <div>
        <h1>We could not find that page</h1>
        <p className="mt-2 text-pretty text-mute">The link may be old or mistyped, or the record is no longer here.</p>
      </div>
      <div className="actions w-full sm:w-auto">
        <Link href={home} className="btn btn-primary">
          Back to home
        </Link>
        <Link href={guide} className="btn btn-plain">
          Open the guide
        </Link>
      </div>
    </section>
  );
}
