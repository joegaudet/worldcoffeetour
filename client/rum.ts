// Benchdog RUM: page views, web vitals, errors and the spans of clicks and fetches, to the OTLP
// endpoint of the server's BENCHDOG_OTLP_URL. The server adds this script to the page only when
// that variable is set (server/otel.ts), so with no URL the browser loads none of it.
import { createConsent } from '@benchdog-ts/client';
import { createRum } from '@benchdog-ts/rum';

const settings = document.querySelector<HTMLScriptElement>(
  'script[data-benchdog-endpoint]',
)?.dataset;

if (settings?.['benchdogEndpoint']) {
  createRum({
    endpoint: settings['benchdogEndpoint'],
    service: 'worldcoffeetour-web',
    environment: settings['benchdogEnvironment'] ?? 'development',
    ...(settings['benchdogRelease']
      ? { release: settings['benchdogRelease'] }
      : {}),
    // The site asks for no consent, so the records stay cookieless: page views, vitals and
    // errors go out with no ids, and the spans and events do not go out.
    consent: createConsent({ mode: 'opt-in' }),
  });
}
