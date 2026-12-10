// The tags of the <head> that the reader pages, the studio and the sign-in page share.

/** The stamp icons for the browser tab and the home screen. */
export const ICON_LINKS =
  '<link rel="icon" type="image/png" href="/icon-64.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">';

/** The studio as an app on the phone (public/studio.webmanifest). */
export const STUDIO_APP_TAGS =
  '<link rel="manifest" href="/studio.webmanifest"><meta name="theme-color" content="#0a0a0a"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Studio">';

/**
 * The head script of Joinery's shell (`SHELL_HEAD_SCRIPT` of `@ember-joinery/ember`): it sets
 * `--jn-shell-strip`, `--jn-shell-page-width` and `--jn-shell-height` before the first paint, so
 * the stamp below is in the middle of the whole screen of the iPhone Duo, its system strip too.
 * shortcut: a copy, because the server cannot import the Ember package; replace it with an
 * import when Joinery gives the script from a module with no components.
 */
export const STUDIO_SHELL_SCRIPT =
  '<script>(function(){' +
  "var installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;" +
  'var gap=outerWidth-innerWidth,strip=0;' +
  'if(gap>=40&&gap<=200)strip=installed?gap:0;' +
  'else{var short=Math.min(outerWidth,outerHeight),long=Math.max(outerWidth,outerHeight);' +
  'var closed=short===466&&long===678,openWide=outerWidth===951&&outerHeight===669;' +
  'var early=gap===0||(innerWidth===screen.width&&innerHeight===screen.height);' +
  'strip=installed&&early&&(closed||openWide)?84:0}' +
  'var root=document.documentElement.style;' +
  "root.setProperty('--jn-shell-strip',strip+'px');" +
  "if(strip)root.setProperty('--jn-shell-page-width',outerWidth-strip+'px');" +
  "if(installed&&outerHeight)root.setProperty('--jn-shell-height',outerHeight+'px')" +
  '})()</script>';

/**
 * What the studio shows before its app draws: the stamp in the middle of a plain background.
 * The site's gradient (--space) showed here before. A plain background also lets Safari fill the
 * rail of the iPhone Duo in the same color. The app hides it when it draws (.studio, .capture).
 * It is in the document, not fixed: a fixed element does not paint in the strip of the Duo.
 */
export const STUDIO_BOOT =
  '<style>html,body{background:var(--background,#0a0a0a)}' +
  '#studio-boot{position:absolute;top:0;left:0;' +
  'width:calc(var(--jn-shell-page-width,100vw) + var(--jn-shell-strip,0px));' +
  'height:var(--jn-shell-height,100dvh);display:grid;place-items:center;animation:studio-boot-in .4s ease-out}' +
  '#studio-boot svg{width:7rem;height:7rem}' +
  '#studio-boot .stamp-fill{fill:var(--stamp-ring,#c98f55)}' +
  'body:has(.studio,.capture)>#studio-boot{display:none}' +
  '@keyframes studio-boot-in{from{opacity:0}}' +
  '@media (prefers-reduced-motion:reduce){#studio-boot{animation:none}}</style>' +
  '<div id="studio-boot" data-testid="studio-boot">' +
  '<svg class="stamp" viewBox="0 0 64 64" role="img" aria-label="World Coffee Tour">' +
  '<defs><filter id="studio-boot-duo" color-interpolation-filters="sRGB">' +
  '<feColorMatrix type="matrix" values="0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0 0 0 1 0"/>' +
  '<feComponentTransfer><feFuncR type="table" tableValues="0.10 0.55 0.95"/>' +
  '<feFuncG type="table" tableValues="0.06 0.35 0.86"/><feFuncB type="table" tableValues="0.03 0.18 0.76"/>' +
  '</feComponentTransfer></filter>' +
  '<clipPath id="studio-boot-face"><circle cx="32" cy="32" r="26"/></clipPath></defs>' +
  '<circle class="stamp-fill" cx="32" cy="32" r="31"/>' +
  '<image href="/joe.jpg" x="6" y="6" width="52" height="52" clip-path="url(#studio-boot-face)" filter="url(#studio-boot-duo)" preserveAspectRatio="xMidYMid slice"/>' +
  '</svg></div>';
