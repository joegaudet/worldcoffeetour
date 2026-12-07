import { LinkTo } from '@ember/routing';
import type { TOC } from '@ember/component/template-only';

/** Joe, the host of the tour, on the first screen of the main page. */
const HostCard: TOC<{ Element: HTMLElement }> = <template>
  <aside class="host-card" aria-label="About Joe" ...attributes>
    <img src="/joe.jpg" alt="Joe Gaudet" width="56" height="56" />
    <p><strong>Hi, I'm Joe.</strong><br />I order a coffee in every city I
      visit, and I post an honest review of each one.
      <LinkTo @route="about">More about me</LinkTo>
      ·
      <a
        href="https://www.instagram.com/joegaudet/"
        target="_blank"
        rel="noopener noreferrer"
      >@joegaudet</a></p>
  </aside>
</template>;

export default HostCard;
