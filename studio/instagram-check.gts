import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import type { ComponentLike } from '@glint/template';
import { RailButton, type RailButtonSignature } from '@ember-joinery/ember';
import { RefreshCw } from './icons';
import type { SyncResult } from '../server/ig-sync';

export type SyncAnswer =
  { ok: true; result: SyncResult } | { ok: false; message: string };

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** The result of a sync in one message. */
export function syncMessage(answer: SyncAnswer): string {
  if (!answer.ok) return answer.message;
  const { added, failed, more, checked } = answer.result;
  if (!added.length)
    return `No new #worldcoffeetour posts on Instagram (${checked} checked).`;
  return [
    `Added ${plural(added.length, 'draft', 'drafts')} from Instagram: ${added
      .map((a) => a.title)
      .join(', ')}.`,
    ...(failed.length
      ? [`${plural(failed.length, 'photo', 'photos')} did not copy.`]
      : []),
    ...(more ? ['More posts wait: check again.'] : []),
  ].join(' ');
}

/**
 * The "Check Instagram" button of the posts list: the same sync as the daily cron. It gives
 * its message to the page (`@onMessage`): the button can be in the rail of the shell, which has
 * no room for words.
 */
export default class InstagramCheck extends Component<{
  Args: {
    onCheck: () => Promise<SyncAnswer>;
    /** Called with each message: the progress, then the result. */
    onMessage: (message: string) => void;
    /** The button to render: a button of a rail group. Default: a rail button of its own. */
    button?: ComponentLike<RailButtonSignature>;
  };
}> {
  @tracked busy = false;

  check = async () => {
    this.busy = true;
    this.args.onMessage('Checking Instagram…');
    try {
      this.args.onMessage(syncMessage(await this.args.onCheck()));
    } finally {
      this.busy = false;
    }
  };

  <template>
    {{#let (if @button @button RailButton) as |CheckButton|}}
      <CheckButton
        @icon={{RefreshCw}}
        @label="Check Instagram"
        disabled={{this.busy}}
        data-testid="instagram-check"
        {{on "click" this.check}}
      />
    {{/let}}
  </template>
}
