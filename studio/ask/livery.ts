import type { LiverySignature } from '@foreman-ts/ember';
import { INTERVIEWER } from '../interview-types';

/** The capture tokens of studio.css (`--cap-*`) as the Joinery tokens of the Foreman chat. */
const colors = {
  background: 'var(--cap-bg)',
  foreground: 'var(--cap-fg)',
  primary: 'var(--cap-accent)',
  primaryForeground: 'var(--cap-accent-ink)',
  muted: 'var(--cap-card)',
  mutedForeground: 'var(--cap-muted)',
  accent: 'var(--cap-accent-soft)',
  accentForeground: 'var(--cap-cream)',
  border: 'var(--cap-line)',
  ring: 'var(--cap-accent)',
};

/** The WCT livery of the Ask phase: the capture screen is dark in both themes. */
export const ASK_LIVERY: NonNullable<LiverySignature['Args']['livery']> = {
  name: 'world-coffee-tour',
  tokens: {
    light: colors,
    dark: colors,
    fonts: {
      body: 'var(--font-sans)',
      heading: 'var(--font-display)',
      mono: 'var(--font-mono)',
    },
    radius: 'full',
    density: 'comfortable',
  },
  personas: [
    {
      agent: INTERVIEWER,
      name: 'Claude',
      accent: 'var(--cap-accent)',
      indicator: 'bars',
    },
  ],
  launcher: { mode: 'inline' },
};
