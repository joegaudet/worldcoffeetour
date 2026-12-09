import Component from '@glimmer/component';
import { service } from '@ember/service';
import type StudioRailService from '../app/services/studio-rail';

/**
 * The main actions of a page. On the iPhone Duo outer screen they go into the rail, under the
 * menu; elsewhere they show where the page puts them.
 */
export default class StudioRailActions extends Component<{
  Blocks: { default: [] };
}> {
  @service('studio-rail') declare rail: StudioRailService;

  get slot() {
    return this.rail.on ? this.rail.slot : null;
  }

  <template>
    {{#if this.slot}}
      {{#in-element this.slot insertBefore=null}}{{yield}}{{/in-element}}
    {{else}}
      {{yield}}
    {{/if}}
  </template>
}
