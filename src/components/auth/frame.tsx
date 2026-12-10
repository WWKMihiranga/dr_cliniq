import { getImageProps } from 'next/image';
import Link from 'next/link';
import { LegalLinks } from '@/components/legal';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme';

/** A 1px blank, taken instead of the picture wherever its panel is hidden. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * The picture is the largest thing on these pages, so it loads first rather than lazily. Its panel shows only on some screens,
 * so the real file is offered only where that panel is visible: a phone downloads nothing it does not show.
 */
function Picture({ media, sizes, className }: { media: string; sizes: string; className: string }) {
  const { props } = getImageProps({ src: '/img/clinic.webp', alt: '', fill: true, sizes });
  return (
    <picture>
      <source media={media} srcSet={props.srcSet} sizes={props.sizes} />
      <img alt="" src={BLANK} loading="eager" fetchPriority="high" decoding="async" style={props.style} className={className} />
    </picture>
  );
}

export function AuthFrame({
  title,
  lead,
  photo,
  wide,
  other,
  children,
}: {
  title: string;
  lead?: React.ReactNode;
  photo?: boolean;
  /** Register and sign in: a wider form area and a narrower picture, so the longer form fits without scrolling. */
  wide?: boolean;
  /** The way to the other door, shown at the top: "Already registered? Sign in" or "New clinic? Register". */
  other?: { ask: string; label: string; href: string };
  children: React.ReactNode;
}) {
  const columns = wide ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]';
  // The header, the form and the footer share one column, so the logo, the title and the links start on one edge.
  // The width counts the side margins, so the column shrinks to fit beside the picture on a small laptop or a tablet held sideways.
  // Tall enough for the picture above the form (a tablet held upright), but not wide enough for it beside.
  const tall = '[@media(min-height:56rem)]:sm:block';
  const box = `mx-auto w-full px-gutter ${wide ? 'max-w-[calc(28rem+2*var(--gutter))] sm:max-w-[calc(40rem+2*var(--gutter))]' : 'max-w-[calc(28rem+2*var(--gutter))]'}`;
  return (
    <div className={`min-h-dvh bg-base-100 ${photo ? `lg:grid ${columns}` : ''}`}>
      <div className="flex min-h-dvh flex-col">
        <header className={`${box} flex h-16 items-center justify-between gap-3`}>
          <Link href="/" aria-label="Home">
            <Logo />
          </Link>
          <div className="flex items-center gap-5">
            {other ? (
              <>
                <p className="text-mute">
                  <span className="hidden sm:inline">{other.ask} </span>
                  <Link href={other.href} className="textlink inline-block py-3">
                    {other.label}
                  </Link>
                </p>
                {/* A thin line keeps the link and the theme button apart. */}
                <span className="h-6 w-px bg-base-300" aria-hidden />
              </>
            ) : null}
            {/* Pulled in on both sides, so the icon, not its tap area, sits 20px from the line and on the form's right edge. */}
            <ThemeToggle className="-mx-3" />
          </div>
        </header>
        {photo ? (
          // A tablet held upright: the picture panel sits above the form instead of beside it, and takes the room the form does not need.
          <div className={`${tall} relative hidden min-h-56 flex-1 border-y border-base-300 bg-base-200 lg:hidden!`}>
            <Picture media="(min-width: 40rem) and (max-width: 63.99rem) and (min-height: 56rem)" sizes="100vw" className="object-contain p-8" />
          </div>
        ) : null}
        {/* Centred beside the picture on larger screens; on a phone it starts at the top, near the keyboard. */}
        <main
          className={`${box} flex flex-1 flex-col pt-6 pb-10 sm:justify-center sm:py-8 ${photo ? '[@media(min-height:56rem)]:sm:flex-none lg:flex-1!' : ''}`}
        >
          <h1>{title}</h1>
          {lead ? <p className="mt-2 text-pretty text-mute">{lead}</p> : null}
          <div className="mt-6">{children}</div>
        </main>
        <footer className={`${box} pb-5 text-sm text-mute`}>
          <LegalLinks />
        </footer>
      </div>
      {photo ? (
        <div className="sticky top-0 hidden h-dvh border-s border-base-300 bg-base-200 lg:block">
          {/* The picture fills a positioned box; a sticky parent alone is not one. */}
          <div className="relative size-full">
            <Picture media="(min-width: 64rem)" sizes="40vw" className="object-contain p-10" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
