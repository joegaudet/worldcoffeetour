import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { LinkTo } from '@ember/routing';
import { Icon, Page } from '@ember-joinery/ember';
import type { CalendarEntry } from '../server/posts-store';
import { STATUS_LABEL } from './posts-page';
import { CalendarDays, ChevronLeft, ChevronRight } from './icons';

interface Signature {
  Args: {
    /** The month that shows: YYYY-MM. */
    month: string;
    /** Today: YYYY-MM-DD (the page marks it, and opens it when it is in the month). */
    today: string;
    /** The posts of the month (server/studio-api.ts GET /calendar). */
    entries: CalendarEntry[];
    /** Asks for another month: YYYY-MM. */
    onMonth: (month: string) => void;
  };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const pad = (n: number) => String(n).padStart(2, '0');
/** The month `by` months after `month` (YYYY-MM). */
const shift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The calendar of the posts: a month, Monday first. A day with posts has a mark for each post
 * (a ring for a post that goes out that day), and a tap lists its posts below the month.
 * The past days show the visits; the days to come show the posts of "Post later".
 */
export default class CalendarPage extends Component<Signature> {
  @tracked picked: string | null = null;

  get title(): string {
    const [y, m] = this.args.month.split('-').map(Number) as [number, number];
    return `${MONTHS[m - 1]} ${y}`;
  }

  get weekdays() {
    return WEEKDAYS;
  }

  /** The cells of the month: blanks before the first day, then one cell for each day. */
  get cells() {
    const [y, m] = this.args.month.split('-').map(Number) as [number, number];
    const first = new Date(Date.UTC(y, m - 1, 1));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7;
    const byDay = new Map<string, CalendarEntry[]>();
    for (const e of this.args.entries)
      byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
    const blanks = Array.from({ length: lead }, (_, i) => ({
      key: `blank-${i}`,
      blank: true as const,
    }));
    const cells = Array.from({ length: days }, (_, i) => {
      const day = i + 1;
      const date = `${this.args.month}-${pad(day)}`;
      const posts = byDay.get(date) ?? [];
      const out = posts.filter((p) => p.kind === 'scheduled').length;
      const visits = posts.length - out;
      const parts = [
        ...(visits ? [plural(visits, 'post')] : []),
        ...(out ? [`${plural(out, 'post')} going out`] : []),
      ];
      return {
        key: date,
        blank: false as const,
        day,
        date,
        busy: posts.length > 0,
        label: `${day} ${MONTHS[(this.args.month.split('-').map(Number)[1] ?? 1) - 1]}, ${parts.join(', ')}`,
        marks: posts.slice(0, 3).map((p) => ({
          id: p.id,
          cover: p.cover,
          scheduled: p.kind === 'scheduled',
        })),
        more: Math.max(0, posts.length - 3),
        today: date === this.args.today,
        past: date < this.args.today,
        picked: date === this.openDay,
      };
    });
    return [...blanks, ...cells];
  }

  /** The day whose posts show: the one tapped, else today when it is in this month. */
  get openDay(): string | null {
    if (this.picked?.startsWith(this.args.month)) return this.picked;
    return this.args.today.startsWith(this.args.month) ? this.args.today : null;
  }

  get dayTitle(): string {
    const date = this.openDay;
    if (!date) return '';
    const [, m, d] = date.split('-').map(Number) as [number, number, number];
    return `${d} ${MONTHS[m - 1]}`;
  }

  get dayPosts() {
    return this.args.entries
      .filter((e) => e.date === this.openDay)
      .map((e) => ({
        ...e,
        meta: `${e.kind === 'scheduled' ? 'Goes out' : 'Visit'} · ${STATUS_LABEL[e.status]}`,
      }));
  }

  pick = (date: string) => {
    this.picked = date;
  };

  previous = () => this.args.onMonth(shift(this.args.month, -1));
  next = () => this.args.onMonth(shift(this.args.month, 1));
  today = () => {
    this.picked = null;
    this.args.onMonth(this.args.today.slice(0, 7));
  };

  <template>
    <Page
      class="studio-page studio-calendar-page"
      data-testid="studio-calendar"
      as |page|
    >
      <page.Header>
        <page.Title>Calendar</page.Title>
        <page.Description>The visits of the tour, and the posts that go out
          later.</page.Description>
      </page.Header>
      <page.Body>
        <div class="calendar-bar">
          <button
            type="button"
            class="calendar-arrow"
            aria-label="Previous month"
            {{on "click" this.previous}}
          ><Icon @icon={{ChevronLeft}} /></button>
          <h2
            class="calendar-month"
            data-testid="calendar-month"
          >{{this.title}}</h2>
          <button
            type="button"
            class="calendar-arrow"
            aria-label="Next month"
            {{on "click" this.next}}
          ><Icon @icon={{ChevronRight}} /></button>
          <button
            type="button"
            class="calendar-today"
            {{on "click" this.today}}
          ><Icon @icon={{CalendarDays}} />Today</button>
        </div>
        <div class="calendar-grid">
          {{#each this.weekdays as |w|}}
            <span class="calendar-weekday" aria-hidden="true">{{w}}</span>
          {{/each}}
          {{#each this.cells key="key" as |cell|}}
            {{#if cell.blank}}
              <span class="calendar-cell is-blank" aria-hidden="true"></span>
            {{else if cell.busy}}
              <button
                type="button"
                class="calendar-cell is-busy
                  {{if cell.today 'is-today'}}
                  {{if cell.past 'is-past'}}
                  {{if cell.picked 'is-picked'}}"
                aria-label={{cell.label}}
                aria-pressed={{if cell.picked "true" "false"}}
                data-testid="calendar-busy-day"
                {{on "click" (fn this.pick cell.date)}}
              >
                <span class="calendar-day">{{cell.day}}</span>
                <span class="calendar-marks" aria-hidden="true">
                  {{#each cell.marks as |mark|}}
                    <span
                      class="calendar-mark {{if mark.scheduled 'is-scheduled'}}"
                    >{{#if mark.cover}}<img
                          src={{mark.cover}}
                          alt=""
                          loading="lazy"
                        />{{/if}}</span>
                  {{/each}}
                  {{#if cell.more}}<span
                      class="calendar-more"
                    >+{{cell.more}}</span>{{/if}}
                </span>
              </button>
            {{else}}
              <span
                class="calendar-cell
                  {{if cell.today 'is-today'}}
                  {{if cell.past 'is-past'}}"
              ><span class="calendar-day">{{cell.day}}</span></span>
            {{/if}}
          {{/each}}
        </div>

        {{#if this.openDay}}
          <section class="calendar-agenda" aria-labelledby="calendar-day">
            <h3 id="calendar-day">{{this.dayTitle}}</h3>
            {{#if this.dayPosts.length}}
              <ul class="calendar-posts" data-testid="calendar-day-posts">
                {{#each this.dayPosts as |p|}}
                  <li>
                    <LinkTo
                      @route="studio.post"
                      @model={{p.id}}
                      class="calendar-post"
                    >
                      {{#if p.cover}}
                        <img
                          class="calendar-post-thumb"
                          src={{p.cover}}
                          alt=""
                          loading="lazy"
                        />
                      {{else}}
                        <span
                          class="calendar-post-thumb is-empty"
                          aria-hidden="true"
                        ></span>
                      {{/if}}
                      <span class="calendar-post-text">
                        <strong>{{p.title}}</strong>
                        <span class="muted">{{p.meta}}</span>
                      </span>
                    </LinkTo>
                  </li>
                {{/each}}
              </ul>
            {{else}}
              <p class="muted">No posts on this day.</p>
            {{/if}}
          </section>
        {{/if}}
      </page.Body>
    </Page>
  </template>
}
