import type { TOC } from '@ember/component/template-only';

interface Signature {
  Element: SVGSVGElement;
  Args: {
    /** The full stamp, with the ring text. Without it: the photo in the ring, for small sizes. */
    full?: boolean;
    /** The cup count in the ring text. */
    cups?: number;
  };
}

/**
 * The logo: a passport stamp around Joe's photo (Instagram), in the two coffee tones of the
 * site. The ring text does not read below 48 px, so the small stamp has only the photo.
 * The colours come from --stamp-ring and --stamp-text (app.css).
 */
const PassportStamp: TOC<Signature> = <template>
  {{#if @full}}
    <svg
      class="stamp"
      viewBox="0 0 200 200"
      role="img"
      aria-label="World Coffee Tour"
      data-testid="passport-stamp"
      ...attributes
    >
      <defs>
        <filter id="stamp-duo" color-interpolation-filters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0 0 0 1 0"
          />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.10 0.55 0.95" />
            <feFuncG type="table" tableValues="0.06 0.35 0.86" />
            <feFuncB type="table" tableValues="0.03 0.18 0.76" />
          </feComponentTransfer>
        </filter>
        <clipPath id="stamp-face"><circle cx="100" cy="100" r="56" /></clipPath>
        <path
          id="stamp-ring"
          d="M100 100m-74 0a74 74 0 1 1 148 0a74 74 0 1 1-148 0"
        />
      </defs>
      <circle class="stamp-line" cx="100" cy="100" r="96" stroke-width="4" />
      <circle
        class="stamp-line"
        cx="100"
        cy="100"
        r="88"
        stroke-width="1.5"
        stroke-dasharray="2 4"
      />
      <text class="stamp-text"><textPath
          href="#stamp-ring"
          data-testid="stamp-ring"
        >WORLD COFFEE TOUR · SINCE 2015 ·
          {{@cups}}
          CUPS ·</textPath></text>
      <circle class="stamp-fill" cx="100" cy="100" r="58" />
      <image
        data-testid="stamp-photo"
        href="/joe.jpg"
        x="44"
        y="44"
        width="112"
        height="112"
        clip-path="url(#stamp-face)"
        filter="url(#stamp-duo)"
        preserveAspectRatio="xMidYMid slice"
      />
      <circle class="stamp-line" cx="100" cy="100" r="56" stroke-width="3" />
    </svg>
  {{else}}
    <svg
      class="stamp"
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid="passport-stamp"
      ...attributes
    >
      <defs>
        <filter id="stamp-duo-s" color-interpolation-filters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0.33 0.5 0.17 0 0 0 0 0 1 0"
          />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.10 0.55 0.95" />
            <feFuncG type="table" tableValues="0.06 0.35 0.86" />
            <feFuncB type="table" tableValues="0.03 0.18 0.76" />
          </feComponentTransfer>
        </filter>
        <clipPath id="stamp-face-s"><circle cx="32" cy="32" r="26" /></clipPath>
      </defs>
      <circle class="stamp-fill" cx="32" cy="32" r="31" />
      <image
        data-testid="stamp-photo"
        href="/joe.jpg"
        x="6"
        y="6"
        width="52"
        height="52"
        clip-path="url(#stamp-face-s)"
        filter="url(#stamp-duo-s)"
        preserveAspectRatio="xMidYMid slice"
      />
    </svg>
  {{/if}}
</template>;

export default PassportStamp;
