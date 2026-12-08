import { LinkTo } from '@ember/routing';
import { AppShell } from '@ember-joinery/ember';
import type { TOC } from '@ember/component/template-only';

/** The frame of each studio page: the navigation beside the page (Joinery AppShell). */
const StudioShell: TOC<{ Blocks: { default: [] } }> = <template>
  <AppShell @name="Studio" class="studio" as |shell|>
    <shell.Sidebar @label="Studio">
      <p class="studio-brand"><strong>World Coffee Tour</strong>
        <span class="muted">Studio</span></p>
      <ul class="studio-nav">
        <li><LinkTo @route="studio.index">Posts</LinkTo></li>
        <li><a href="/studio/comments">Comments</a></li>
        <li><a href="/studio/passkeys">Passkeys</a></li>
        <li><a href="/">The tour ↗</a></li>
      </ul>
      <form method="post" action="/studio/logout" class="studio-signout">
        <button type="submit" class="btn small">Sign out</button>
      </form>
    </shell.Sidebar>
    <shell.Main>
      {{yield}}
    </shell.Main>
  </AppShell>
</template>;

export default StudioShell;
