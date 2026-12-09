import Component from '@glimmer/component';
import { LinkTo } from '@ember/routing';
import { service } from '@ember/service';
import { Breadcrumb } from '@ember-joinery/ember';
import type StudioCrumbsService from '../app/services/studio-crumbs';

interface Signature {
  Args: {
    /** The pages above this one, each a label and a route. */
    trail: readonly { label: string; route: string }[];
    /** The label of this page: the last crumb. */
    page: string;
  };
}

/**
 * The breadcrumbs of a studio page. In the studio shell they go into the top bar, under the
 * wordmark; without the shell (a test of one page) they show where the page puts them.
 */
export default class StudioCrumbs extends Component<Signature> {
  @service('studio-crumbs') declare crumbs: StudioCrumbsService;

  <template>
    {{#if this.crumbs.slot}}
      {{#in-element this.crumbs.slot insertBefore=null}}
        <Breadcrumb data-testid="studio-crumbs" as |c|>
          <c.List>
            {{#each @trail as |step|}}
              <c.Item>
                <LinkTo @route={{step.route}} {{c.link}}>{{step.label}}</LinkTo>
              </c.Item>
              <c.Separator />
            {{/each}}
            <c.Item><c.Page>{{@page}}</c.Page></c.Item>
          </c.List>
        </Breadcrumb>
      {{/in-element}}
    {{else}}
      <Breadcrumb data-testid="studio-crumbs" as |c|>
        <c.List>
          {{#each @trail as |step|}}
            <c.Item>
              <LinkTo @route={{step.route}} {{c.link}}>{{step.label}}</LinkTo>
            </c.Item>
            <c.Separator />
          {{/each}}
          <c.Item><c.Page>{{@page}}</c.Page></c.Item>
        </c.List>
      </Breadcrumb>
    {{/if}}
  </template>
}
