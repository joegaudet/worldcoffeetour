import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import WorkbenchCredits from 'worldcoffeetour/components/workbench-credits';
import { WorkbenchCreditsHarness } from 'worldcoffeetour/tests/harnesses/brand.harness';

const TOOLS = [
  ['Veneer', 'veneer', 'Server render'],
  ['Meridian', 'meridian', 'Globe'],
  ['Scribe', 'scribe', 'Search'],
  ['Joinery', 'joinery', 'Components'],
] as const;

module('Integration | Component | workbench-credits', function (hooks) {
  setupRenderingTest(hooks);

  test('it credits the Ember Workbench and each tool the site uses, as Joinery cards', async function () {
    await render(<template><WorkbenchCredits /></template>);
    const credits = new WorkbenchCreditsHarness(ember());
    await credits.workbenchLink.should.equal('https://ember-workbench.dev/');
    await credits.toolCards.should.deep.equal({
      cards: TOOLS.map(([name, path, job]) => [
        name,
        `https://ember-workbench.dev/${path}/`,
        job,
      ]),
      joinery: true,
    });
  });
});
