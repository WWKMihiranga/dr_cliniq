'use client';

/**
 * Decides, before the first paint, whether the opening plays: home page, first page of the visit, motion allowed.
 * "in" plays the opening, "out" hands over to the page, and a tap or key skips straight to "out".
 */
const SCRIPT = `try{var d=document.documentElement;if(location.pathname==='/'&&!sessionStorage.getItem('kq-splash')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){sessionStorage.setItem('kq-splash','1');d.setAttribute('data-splash','in');var t,out=function(){if(d.getAttribute('data-splash')!=='in')return;clearTimeout(t);d.setAttribute('data-splash','out');setTimeout(function(){d.removeAttribute('data-splash')},1150)};t=setTimeout(out,1850);addEventListener('pointerdown',out,{once:true});addEventListener('keydown',out,{once:true})}}catch(e){}`;

/**
 * Goes in the root layout's head and runs from the server's HTML, before the first paint.
 * If the browser ever has to draw the layout again (a "not found" inside a portal does), the copy it makes is marked
 * as plain text: it would not run anyway, and React no longer warns about a script it cannot run.
 */
export function SplashScript() {
  return (
    <script
      type={typeof window === 'undefined' ? undefined : 'text/plain'}
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: constant string, must run before first paint
      dangerouslySetInnerHTML={{ __html: SCRIPT }}
    />
  );
}
