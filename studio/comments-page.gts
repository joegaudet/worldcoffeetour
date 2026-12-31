import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { Button, Empty, Icon, Item, Page, Tabs } from '@ember-joinery/ember';
import type { StudioComment } from '../server/community-store';
import type { StudioComments } from './types';
import { Check, Trash2 } from './icons';

type State = 'approved' | 'removed';
const DONE: Record<State, string> = {
  approved: 'Approved',
  removed: 'Removed',
};
/** The city of a suggestion, and what to order there when the reader said it. */
const placeAndOrder = (s: { city: string; order: string }) =>
  [s.city, s.order].filter(Boolean).join(' · ');
const day = (iso: string) => iso.slice(0, 10);
const stopUrl = (c: StudioComment) =>
  `/coffee/${encodeURIComponent(c.postSlug)}`;
const label = (verb: string, c: StudioComment) =>
  `${verb} the comment of ${c.name}`;

/**
 * The moderation of the readers' comments: a comment shows on its stop only after an approve.
 * The suggestions are the cafes that readers propose.
 */
export default class CommentsPage extends Component<{
  Args: {
    data: StudioComments;
    /** Approves or removes a comment. Gives false when the server refuses. */
    onSetState: (id: string, state: State) => Promise<boolean>;
  };
}> {
  @tracked message = '';
  /** The comments that this page moved, by id: they leave their list at once. */
  @tracked moved: Record<string, State> = {};

  get pending() {
    return this.args.data.pending.filter((c) => !this.moved[c.id]);
  }

  get approved() {
    const now = this.args.data.pending.filter(
      (c) => this.moved[c.id] === 'approved',
    );
    return [...now, ...this.args.data.approved].filter(
      (c) => this.moved[c.id] !== 'removed',
    );
  }

  set = async (comment: StudioComment, state: State) => {
    const ok = await this.args.onSetState(comment.id, state);
    if (ok) this.moved = { ...this.moved, [comment.id]: state };
    this.message = ok
      ? `${DONE[state]} the comment from ${comment.name}.`
      : `The comment from ${comment.name} did not change. Try again.`;
  };

  <template>
    <Page class="studio-page" data-testid="studio-comments" as |page|>
      <page.Header>
        <page.Title>Comments</page.Title>
        <page.Description>A reader's comment shows on its stop after you approve
          it.</page.Description>
      </page.Header>
      <page.Body>
        <p role="status" class="studio-message">{{this.message}}</p>
        <Tabs @defaultValue="pending" as |t|>
          <t.List>
            <t.Trigger @value="pending">Pending
              <span class="muted">{{this.pending.length}}</span></t.Trigger>
            <t.Trigger @value="approved">Approved
              <span class="muted">{{this.approved.length}}</span></t.Trigger>
            <t.Trigger @value="suggestions">Suggestions
              <span
                class="muted"
              >{{@data.suggestions.length}}</span></t.Trigger>
          </t.List>
          <t.Content @value="pending">
            {{#each this.pending as |c|}}
              <Item @variant="outline" data-testid="studio-comment" as |i|>
                <i.Content>
                  <i.Title>{{c.name}}
                    <span class="muted">on</span>
                    <a
                      href={{stopUrl c}}
                      target="_blank"
                      rel="noopener noreferrer"
                    >{{c.postTitle}}</a></i.Title>
                  <i.Description>{{c.body}}</i.Description>
                  <span class="muted">{{day c.createdAt}}</span>
                </i.Content>
                <i.Actions>
                  <Button
                    @size="sm"
                    aria-label={{label "Approve" c}}
                    {{on "click" (fn this.set c "approved")}}
                  ><Icon @icon={{Check}} />Approve</Button>
                  <Button
                    @size="sm"
                    @variant="outline"
                    aria-label={{label "Remove" c}}
                    {{on "click" (fn this.set c "removed")}}
                  ><Icon @icon={{Trash2}} />Remove</Button>
                </i.Actions>
              </Item>
            {{else}}
              <Empty data-testid="studio-comments-empty" as |e|>
                <e.Header>
                  <e.Title>Nothing to review.</e.Title>
                  <e.Description>New comments from readers show here.</e.Description>
                </e.Header>
              </Empty>
            {{/each}}
          </t.Content>
          <t.Content @value="approved">
            {{#each this.approved as |c|}}
              <Item @variant="outline" data-testid="studio-comment" as |i|>
                <i.Content>
                  <i.Title>{{c.name}}
                    <span class="muted">on</span>
                    <a
                      href={{stopUrl c}}
                      target="_blank"
                      rel="noopener noreferrer"
                    >{{c.postTitle}}</a></i.Title>
                  <i.Description>{{c.body}}</i.Description>
                  <span class="muted">{{day c.createdAt}}</span>
                </i.Content>
                <i.Actions>
                  <Button
                    @size="sm"
                    @variant="outline"
                    aria-label={{label "Remove" c}}
                    {{on "click" (fn this.set c "removed")}}
                  ><Icon @icon={{Trash2}} />Remove</Button>
                </i.Actions>
              </Item>
            {{else}}
              <Empty data-testid="studio-comments-empty" as |e|>
                <e.Header>
                  <e.Title>No approved comments yet.</e.Title>
                </e.Header>
              </Empty>
            {{/each}}
          </t.Content>
          <t.Content @value="suggestions">
            {{#each @data.suggestions as |s|}}
              <Item @variant="outline" data-testid="studio-comment" as |i|>
                <i.Content>
                  <i.Title>{{s.name}}</i.Title>
                  <i.Description>{{placeAndOrder s}}</i.Description>
                  <span class="muted">{{day s.createdAt}}</span>
                </i.Content>
              </Item>
            {{else}}
              <Empty data-testid="studio-comments-empty" as |e|>
                <e.Header>
                  <e.Title>No suggestions yet.</e.Title>
                  <e.Description>Cafes that readers suggest show here.</e.Description>
                </e.Header>
              </Empty>
            {{/each}}
          </t.Content>
        </Tabs>
      </page.Body>
    </Page>
  </template>
}
