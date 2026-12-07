import type { TOC } from '@ember/component/template-only';
import { Badge, Card } from '@ember-joinery/ember';

interface Tool {
  name: string;
  path: string;
  logo: string;
  role: string;
  does: string;
}

/** The Workbench tools that make this site, in the order a page meets them. */
const TOOLS: Tool[] = [
  {
    name: 'Veneer',
    path: 'veneer',
    logo: 'veneer',
    role: 'Server render',
    does: 'Renders each page on the server, then the Ember app takes over the same HTML.',
  },
  {
    name: 'Meridian',
    path: 'meridian',
    logo: 'meridian',
    role: 'Globe',
    does: 'The MapLibre globe, the pins and the flights from stop to stop.',
  },
  {
    name: 'Scribe',
    path: 'scribe',
    logo: 'scribe',
    role: 'Search',
    does: 'The ⌘K palette, the search over every stop and the "More like this" picks.',
  },
  {
    name: 'Joinery',
    path: 'joinery',
    logo: 'ember-joinery',
    role: 'Components',
    does: 'The cards and badges on this page, on the coffee tokens of the site.',
  },
];

/** "Built with the Ember Workbench": the tools of the site, as Joinery cards. */
const WorkbenchCredits: TOC<{ Element: HTMLElement }> = <template>
  <section class="workbench" aria-labelledby="workbench-h" ...attributes>
    <h2 class="display" id="workbench-h"><img
        src="/workbench/workbench.svg"
        alt=""
        width="28"
        height="28"
      />Built with
      <a class="workbench-link" href="https://ember-workbench.dev/">the Ember
        Workbench</a></h2>
    <p class="muted">Joe makes these Ember tools, and this site uses four of
      them.</p>
    <div class="workbench-grid">
      {{#each TOOLS as |tool|}}
        <Card @size="sm" @as="article" as |c|>
          <c.Header>
            <c.Title><img
                src="/workbench/{{tool.logo}}.svg"
                alt=""
                width="24"
                height="24"
              /><a
                class="workbench-link"
                href="https://ember-workbench.dev/{{tool.path}}/"
              >{{tool.name}}</a></c.Title>
            <c.Action><Badge
                @variant="outline"
                data-testid="tool-role"
              >{{tool.role}}</Badge></c.Action>
          </c.Header>
          <c.Content><p>{{tool.does}}</p></c.Content>
        </Card>
      {{/each}}
    </div>
  </section>
</template>;

export default WorkbenchCredits;
