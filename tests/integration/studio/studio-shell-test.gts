import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { click, render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import StudioShell from '../../../studio/studio-shell';
import StudioCrumbs from '../../../studio/studio-crumbs';
import {
  RailAction,
  ShellMenuItems,
  ShellToolbarItems,
} from '@ember-joinery/ember';
import { StudioShellHarness } from 'worldcoffeetour/tests/harnesses/studio-shell.harness';
import {
  allowStudio,
  OWNER_PAGES,
  resetStudioAuthz,
} from 'worldcoffeetour/tests/helpers/studio-authz';

const JOE = { username: 'joe', name: 'Joe Gaudet', role: 'owner' } as const;
/** The installed app on the closed iPhone Duo, in portrait: the page is 84 px narrower. */
const DUO = {
  installed: true,
  outerWidth: 466,
  outerHeight: 678,
  innerWidth: 382,
  innerHeight: 678,
  screenWidth: 466,
  screenHeight: 678,
  angle: 0,
  finePointer: false,
};

const BO = { username: 'bo', name: null, role: 'moderator' } as const;

module('Integration | Studio | shell', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
    allowStudio(...OWNER_PAGES);
  });
  hooks.afterEach(function () {
    resetStudioAuthz();
    globalThis.JOINERY_DEVICE_POSTURE = undefined;
  });

  test('the sidebar has the content and site groups, and the page beside it', async function (assert) {
    await render(
      <template>
        <StudioShell @pending={{3}} @user={{JOE}}><p>The page</p></StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.deepEqual(await shell.groups(), ['Content', 'Team', 'Site']);
    assert.deepEqual(await shell.links(), [
      'Posts',
      'Calendar',
      'Cafes',
      'Comments 3',
      'Users',
      'The tour',
    ]);
    assert.strictEqual(await shell.page(), 'The page');
  });

  test('the top bar has the wordmark, and the crumbs of the page', async function (assert) {
    const trail = [{ label: 'Posts', route: 'studio.index' }];
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <StudioCrumbs @trail={{trail}} @page="Cafe Ojo" />
          <p>The page</p>
        </StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.strictEqual(await shell.brand(), 'World Coffee Tour Studio');
    assert.deepEqual(await shell.crumbs(), ['Posts', 'Cafe Ojo']);
    assert.strictEqual(await shell.page(), 'The page');
  });

  test('on the Duo outer screen the rail holds the menu and the actions of the page', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <ShellToolbarItems>
            <RailAction @label="New post" />
          </ShellToolbarItems>
          <p>The page</p>
        </StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    assert.deepEqual(await shell.rail(), ['Menu', 'New post']);
    assert.strictEqual(await shell.page(), 'The page');
  });

  test('on the Duo outer screen the main action stays in the rail while the menu is open', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <ShellMenuItems>
            <RailAction @label="New at a cafe" />
          </ShellMenuItems>
          <p>The page</p>
        </StudioShell>
      </template>,
    );
    // The rail has one set for the page and one for the menu: only one is on.
    const shown = () =>
      Array.from(
        document.querySelectorAll('[data-jn-rail-set][data-on] button'),
        (button) => (button.textContent ?? '').trim(),
      );
    await settled();
    assert.false(
      shown().includes('New at a cafe'),
      'not in the set of the page',
    );
    await click('[data-jn-shell-toolbar] [data-slot="sidebar-trigger"]');
    assert.true(shown().includes('New at a cafe'), 'in the set of the menu');
  });

  test('on a desktop there is no rail: the actions stay in the page', async function (assert) {
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <ShellToolbarItems>
            <RailAction @label="New post" />
          </ShellToolbarItems>
        </StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.deepEqual(await shell.rail(), []);
    assert.strictEqual(await shell.page(), 'New post');
  });

  test('no crumbs when the page gives none', async function (assert) {
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.deepEqual(await shell.crumbs(), []);
  });

  test('no badge when no comment waits', async function (assert) {
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.true((await shell.links()).includes('Comments'));
  });

  test('the user menu in the footer has the passkeys, the tour and sign out', async function (assert) {
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.strictEqual(await shell.user(), 'joe Owner');
    assert.deepEqual(await shell.openUserMenu(), [
      'Password',
      'Passkeys',
      'The tour',
      'Sign out',
    ]);
    assert.strictEqual(await shell.signOutAction(), '/studio/logout');
  });

  test('a moderator sees only the comments, and the name and role of the user', async function () {
    allowStudio('read:comment');
    await render(
      <template><StudioShell @pending={{2}} @user={{BO}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await shell.groups.should.eql(['Content', 'Site']);
    await shell.links.should.eql(['Comments 2', 'The tour']);
    await shell.user.should.equal('bo Moderator');
  });
});
