import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CalendarPage from '../../../studio/calendar-page';
import type { CalendarEntry } from '../../../server/posts-store';
import { StudioCalendarHarness } from 'worldcoffeetour/tests/harnesses/studio-calendar.harness';

const ENTRIES: CalendarEntry[] = [
  {
    id: 'b',
    title: 'Bean There',
    status: 'published',
    cover: null,
    date: '2026-12-03',
    kind: 'visit',
  },
  {
    id: 'c',
    title: 'Cafe Ojo',
    status: 'draft',
    cover: null,
    date: '2026-12-03',
    kind: 'visit',
  },
  {
    id: 'd',
    title: 'Pace Coffee',
    status: 'draft',
    cover: null,
    date: '2026-12-24',
    kind: 'scheduled',
  },
];

module('Integration | Studio | calendar page', function (hooks) {
  setupRenderingTest(hooks);

  test('it shows the month with a mark on each day that has posts', async function () {
    const noop = () => {};
    await render(
      <template>
        <CalendarPage
          @month="2026-12"
          @today="2026-12-09"
          @entries={{ENTRIES}}
          @onMonth={{noop}}
        />
      </template>,
    );
    const page = new StudioCalendarHarness(ember());
    await page.month.should.equal('December 2026');
    await page.busyDays.should.deep.equal([
      '3 December, 2 posts',
      '24 December, 1 post going out',
    ]);
  });

  test('a day lists its posts: the visits, and the posts that go out that day', async function (assert) {
    (this.owner as ApplicationInstance).setupRouter();
    const noop = () => {};
    await render(
      <template>
        <CalendarPage
          @month="2026-12"
          @today="2026-12-09"
          @entries={{ENTRIES}}
          @onMonth={{noop}}
        />
      </template>,
    );
    const page = new StudioCalendarHarness(ember());
    await page.pickDay('3 December, 2 posts');
    await settled();
    await page.dayPosts.should.deep.equal([
      'Bean There Visit · Published',
      'Cafe Ojo Visit · Draft',
    ]);
    assert
      .dom('[data-testid="calendar-day-posts"] a[href="/studio/posts/b"]')
      .exists();
    await page.pickDay('24 December, 1 post going out');
    await settled();
    await page.dayPosts.should.deep.equal(['Pace Coffee Goes out · Draft']);
  });

  test('the arrows and Today ask for another month', async function (assert) {
    const asked: string[] = [];
    const month = (m: string) => asked.push(m);
    await render(
      <template>
        <CalendarPage
          @month="2026-12"
          @today="2026-12-09"
          @entries={{ENTRIES}}
          @onMonth={{month}}
        />
      </template>,
    );
    const page = new StudioCalendarHarness(ember());
    await page.next();
    await page.previous();
    await page.today();
    assert.deepEqual(asked, ['2027-01', '2026-11', '2026-12']);
  });
});
