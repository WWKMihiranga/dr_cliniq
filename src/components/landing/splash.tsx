import { MARK_PATH } from '@/components/logo';
import { brand } from '@/config/brand';

/**
 * The opening itself. Hidden unless the script above turned it on. CSS only.
 * The stethoscope draws itself, the heartbeat pulses twice from the chest piece, and the name slides out from behind the tile.
 */
export function Splash() {
  const [first, ...rest] = brand.name.split(' ');
  return (
    <div className="splash" aria-hidden>
      <div className="splash-lockup">
        <span className="splash-pulse">
          <svg aria-hidden="true" viewBox="0 0 40 40" className="splash-mark">
            <rect className="splash-tile" width="40" height="40" rx="10" />
            <path className="splash-beat" pathLength="1" d={MARK_PATH} fill="none" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <i className="splash-ring" />
          <i className="splash-ring" />
        </span>
        <span className="splash-name">
          {rest.length ? <span className="splash-dr">{first}</span> : null}
          <span className="splash-clip">
            <span className="splash-word">{rest.length ? rest.join(' ') : first}</span>
          </span>
        </span>
      </div>
      <span className="splash-tag">{brand.tagline}</span>
    </div>
  );
}
