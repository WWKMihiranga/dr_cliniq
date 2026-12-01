import { brand } from '@/config/brand';

const SCRIPT = `try{if(!sessionStorage.getItem('kq-splash')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){sessionStorage.setItem('kq-splash','1');var d=document.documentElement,x=function(){d.removeAttribute('data-splash')};d.setAttribute('data-splash','');setTimeout(x,2100);addEventListener('pointerdown',x,{once:true});addEventListener('keydown',x,{once:true})}}catch(e){}`;

/** Plays once per browser visit. CSS only; the script just decides whether to show it. */
export function Splash() {
  return (
    <>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: constant string, must run before first paint */}
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      <div className="splash" aria-hidden>
        <svg aria-hidden="true" viewBox="0 0 420 120" className="w-[min(72vw,26rem)]">
          <path
            pathLength="1"
            d="M10 60h110l18 34 46-84 24 72 18-22h168"
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="394" cy="60" r="11" fill="#ffc145" />
        </svg>
        <b className="text-4xl tracking-tight">{brand.name}</b>
      </div>
    </>
  );
}
