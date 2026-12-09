// The tags of the <head> that the reader pages, the studio and the sign-in page share.

/** The stamp icons for the browser tab and the home screen. */
export const ICON_LINKS =
  '<link rel="icon" type="image/png" href="/icon-64.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">';

/** The studio as an app on the phone (public/studio.webmanifest). */
export const STUDIO_APP_TAGS =
  '<link rel="manifest" href="/studio.webmanifest"><meta name="theme-color" content="#0a0a0a"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Studio">';

/**
 * What the studio shows before its app draws: the stamp in the middle of a plain background.
 * The site's gradient (--space) showed here before. A plain background also lets Safari fill the
 * rail of the iPhone Duo in the same color. The app hides it when it draws (.studio, .capture).
 */
export const STUDIO_BOOT =
  '<style>html,body{background:var(--background,#0a0a0a)}' +
  '#studio-boot{position:fixed;inset:0;display:grid;place-items:center;animation:studio-boot-in .4s ease-out}' +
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
