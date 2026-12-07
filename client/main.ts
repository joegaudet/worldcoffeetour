// The browser entry. The reader pages are server HTML; only the maps render in the browser.
// It uses `renderComponent` of `@ember/renderer` (RFC 1099), as the islands of Veneer do.
import { renderComponent } from '@ember/renderer';
import TourMap from 'worldcoffeetour/components/tour-map';

for (const element of document.querySelectorAll<HTMLElement>(
  '[data-map-props]',
)) {
  const into = element.querySelector('.tour-map-root');
  if (!into) continue;
  const args = JSON.parse(element.dataset['mapProps'] ?? '{}') as Record<
    string,
    unknown
  >;
  into.replaceChildren();
  renderComponent(TourMap, { into, args, owner: {} });
}
