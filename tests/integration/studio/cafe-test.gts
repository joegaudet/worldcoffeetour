import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import CafePicker from '../../../studio/cafe-picker';
import CafePage from '../../../studio/cafe-page';
import type {
  CafeDetail,
  CafeInput,
  CafeSummary,
} from '../../../server/posts-store';
import type { CafeResult } from '../../../studio/types';
import {
  CafePickerHarness,
  StudioCafeHarness,
} from 'worldcoffeetour/tests/harnesses/studio-cafe.harness';

const ojo: CafeSummary = {
  id: 'c1',
  name: 'Cafe Ojo',
  city: 'Toronto',
  country: 'Canada',
  pinned: true,
};

/**
 * MapLibre does not load in these tests (no WebGL, no tiles): the map stays an empty frame.
 * A rejected load ends Meridian's test waiter. The catch marks the rejection as handled.
 */
function noMap(): Promise<never> {
  const failed = Promise.reject(new Error('No map in the tests.'));
  failed.catch(() => {});
  return failed;
}

module('Integration | Studio | cafe picker', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it finds cafes by the search text, and gives the chosen one to the post', async function (assert) {
    const searched: string[] = [];
    const picked: (string | null)[] = [];
    const search = (q: string) => {
      searched.push(q);
      return Promise.resolve([ojo]);
    };
    const pick = (id: string | null) => {
      picked.push(id);
      return Promise.resolve();
    };
    const none = () => Promise.resolve();
    await render(
      <template>
        <CafePicker
          @cafe={{null}}
          @onSearch={{search}}
          @onPick={{pick}}
          @onNew={{none}}
        />
      </template>,
    );
    const picker = new CafePickerHarness(ember());
    await picker.current.should.equal('');
    await picker.search('toro');
    await settled();
    assert.deepEqual(searched, ['toro']);
    await picker.results.should.deep.equal(['Cafe Ojo, Toronto']);
    await picker.pick(/Cafe Ojo/);
    assert.deepEqual(picked, ['c1']);
  });

  test('it makes a new cafe with the search text, and removes the cafe of the post', async function (assert) {
    const made: string[] = [];
    const picked: (string | null)[] = [];
    const search = () => Promise.resolve([]);
    const pick = (id: string | null) => {
      picked.push(id);
      return Promise.resolve();
    };
    const make = (name: string) => {
      made.push(name);
      return Promise.resolve();
    };
    await render(
      <template>
        <CafePicker
          @cafe={{ojo}}
          @onSearch={{search}}
          @onPick={{pick}}
          @onNew={{make}}
        />
      </template>,
    );
    const picker = new CafePickerHarness(ember());
    await picker.current.should.equal('Cafe Ojo');
    await picker.search('  Pilot Coffee ');
    await settled();
    await picker.clickNew();
    assert.deepEqual(made, ['Pilot Coffee']);
    await picker.clickRemove();
    assert.deepEqual(picked, [null]);
  });
});

const cafe: CafeDetail = {
  id: 'c1',
  name: 'Cafe Ojo',
  city: 'Toronto',
  country: 'Canada',
  continent: 'North America',
  lat: 43.65,
  lng: -79.4,
  pinned: true,
};

module('Integration | Studio | cafe page', function (hooks) {
  setupRenderingTest(hooks);
  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
  });

  test('it shows the cafe and its pin', async function () {
    const save = () => Promise.resolve<CafeResult>({ ok: true, cafe });
    await render(
      <template>
        <CafePage @cafe={{cafe}} @onSave={{save}} @mapLib={{(noMap)}} />
      </template>,
    );
    const page = new StudioCafeHarness(ember());
    await page.crumbs.should.deep.equal(['Cafes', 'Cafe Ojo']);
    await page.heading.should.equal('Cafe Ojo');
    await page.pin.should.equal('43.65, -79.4');
  });

  test('a save sends all the fields, with the pin from pasted coordinates', async function (assert) {
    const sent: CafeInput[] = [];
    const save = (input: CafeInput) => {
      sent.push(input);
      return Promise.resolve<CafeResult>({
        ok: true,
        cafe: { ...cafe, ...input },
      });
    };
    await render(
      <template>
        <CafePage @cafe={{cafe}} @onSave={{save}} @mapLib={{(noMap)}} />
      </template>,
    );
    const page = new StudioCafeHarness(ember());
    await page.fill('Coordinates', '-12.1219, -77.0297');
    await page.pin.should.equal('-12.1219, -77.0297');
    await page.fill('Address', '1 Queen St W');
    await page.clickSave();
    await settled();
    assert.deepEqual(sent, [
      {
        name: 'Cafe Ojo',
        address: '1 Queen St W',
        city: 'Toronto',
        country: 'Canada',
        continent: 'North America',
        lat: -12.1219,
        lng: -77.0297,
      },
    ]);
    await page.message.should.equal('Saved.');
  });

  test('a removed pin is not in the save, and coordinates that do not read are refused', async function (assert) {
    const sent: CafeInput[] = [];
    const save = (input: CafeInput) => {
      sent.push(input);
      return Promise.resolve<CafeResult>({ ok: false, message: 'No.' });
    };
    await render(
      <template>
        <CafePage @cafe={{cafe}} @onSave={{save}} @mapLib={{(noMap)}} />
      </template>,
    );
    const page = new StudioCafeHarness(ember());
    await page.fill('Coordinates', 'near the park');
    await page.message.should.equal(
      'Give the coordinates as: latitude, longitude.',
    );
    await page.pin.should.equal('43.65, -79.4');
    await page.clickRemovePin();
    await page.pin.should.equal('No pin');
    await page.clickSave();
    await settled();
    assert.false('lat' in sent[0]!);
    assert.false('lng' in sent[0]!);
    await page.message.should.equal('No.');
  });
});
