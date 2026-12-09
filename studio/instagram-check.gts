import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { on } from '@ember/modifier';
import { Button, Icon } from '@ember-joinery/ember';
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

/** The "Check Instagram" button of the posts list: the same sync as the daily cron. */
export default class InstagramCheck extends Component<{
  Args: { onCheck: () => Promise<SyncAnswer> };
}> {
  @tracked busy = false;
  @tracked message = '';

  check = async () => {
    this.busy = true;
    this.message = 'Checking Instagram…';
    try {
      this.message = syncMessage(await this.args.onCheck());
    } finally {
      this.busy = false;
    }
  };

  <template>
    <div class="instagram-check" data-testid="instagram-check">
      <Button
        @variant="outline"
        type="button"
        disabled={{this.busy}}
        {{on "click" this.check}}
      ><Icon @icon={{RefreshCw}} />Check Instagram</Button>
      <p role="status" class="studio-message">{{this.message}}</p>
    </div>
  </template>
}
