import { MARK_PATH } from '@/components/logo';
import { brand } from '@/config/brand';

/**
 * Decides, before the first paint, whether the opening plays: home page, first page of the visit, motion allowed.
 * "in" plays the opening, "out" hands over to the page, and a tap or key skips straight to "out".
 */
const SCRIPT = `try{var d=document.documentElement;if(location.pathname==='/'&&!sessionStorage.getItem('kq-splash')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){sessionStorage.setItem('kq-splash','1');d.setAttribute('data-splash','in');var t,out=function(){if(d.getAttribute('data-splash')!=='in')return;clearTimeout(t);d.setAttribute('data-splash','out');setTimeout(function(){d.removeAttribute('data-splash')},1150)};t=setTimeout(out,1850);addEventListener('pointerdown',out,{once:true});addEventListener('keydown',out,{once:true})}}catch(e){}`;

/**
 * Goes in the root layout's head. The layout is never drawn again in the browser,
 * so React never has to create this script on the client, where it would not run.
 */
export function SplashScript() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: constant string, must run before first paint
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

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
