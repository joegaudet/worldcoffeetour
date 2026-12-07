import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { modifier } from 'ember-modifier';

/**
 * Renders its block in the browser only, after the app takes over the server DOM. The server and
 * the first browser render are the same (an empty marker), so rehydration keeps its place.
 * For parts that touch `document` or `localStorage` when they start (the Scribe palette).
 */
export default class ClientOnly extends Component<{ Blocks: { default: [] } }> {
  @tracked ready = false;

  mounted = modifier(() => {
    // After the render: a change of tracked state during the render is not allowed.
    queueMicrotask(() => (this.ready = true));
  });

  <template>
    <span hidden {{this.mounted}}></span>
    {{#if this.ready}}{{yield}}{{/if}}
  </template>
}
