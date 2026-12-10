import type { Pose } from '@/lib/guide/types';

/*
 * Pip, the guide: the round chest piece of the logo's stethoscope, with its tube curling up on top.
 * Drawn in the brand's own teal in both themes, so Pip looks the same everywhere. Blinks now and then (CSS, see globals).
 */
const TEAL = '#0b6a8f';
const INK = '#14242f';

const arms: Record<Pose, React.ReactNode> = {
  wave: (
    <g className="pip-wave">
      <path d="M63 47c7-2 10-8 10-14" fill="none" stroke={TEAL} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="73" cy="32" r="3.6" fill={TEAL} />
    </g>
  ),
  point: (
    <>
      <path d="M64 50h11" fill="none" stroke={TEAL} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="76" cy="50" r="3.6" fill={TEAL} />
    </>
  ),
  cheer: (
    <>
      <path d="M17 47c-7-2-10-8-10-14M63 47c7-2 10-8 10-14" fill="none" stroke={TEAL} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="7" cy="32" r="3.6" fill={TEAL} />
      <circle cx="73" cy="32" r="3.6" fill={TEAL} />
    </>
  ),
};

// Pointing, Pip looks toward the highlight; cheering, the eyes close in a smile.
const face: Record<Pose, React.ReactNode> = {
  wave: (
    <>
      <ellipse className="pip-eye" cx="34" cy="43" rx="2.5" ry="3.3" fill={INK} />
      <ellipse className="pip-eye" cx="46" cy="43" rx="2.5" ry="3.3" fill={INK} />
      <path d="M35.5 50.5q4.5 4 9 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  point: (
    <>
      <ellipse className="pip-eye" cx="36" cy="43" rx="2.5" ry="3.3" fill={INK} />
      <ellipse className="pip-eye" cx="48" cy="43" rx="2.5" ry="3.3" fill={INK} />
      <path d="M37.5 50.5q3.5 2.5 7 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  cheer: (
    <>
      <path d="M31 44q3-4 6 0M43 44q3-4 6 0" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M34.5 49.5q5.5 6 11 0z" fill={INK} />
    </>
  ),
};

export function Pip({ pose = 'point', className = 'size-12' }: { pose?: Pose; className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={`pip flex-none overflow-visible ${className}`} aria-hidden>
      <path d="M40 18C40 7 52 3 58 9" fill="none" stroke={TEAL} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="59.5" cy="10.5" r="3.6" fill={TEAL} />
      {arms[pose]}
      <circle cx="40" cy="46" r="25" fill={TEAL} />
      <circle cx="40" cy="46" r="18" fill="#fff" />
      <circle cx="30" cy="50" r="2.4" fill="#ffc145" opacity=".6" />
      <circle cx="50" cy="50" r="2.4" fill="#ffc145" opacity=".6" />
      {face[pose]}
    </svg>
  );
}
