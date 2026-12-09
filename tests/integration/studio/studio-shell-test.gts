import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import StudioShell from '../../../studio/studio-shell';
import StudioCrumbs from '../../../studio/studio-crumbs';
import { ShellToolbarItems } from '@ember-joinery/ember';
import 'worldcoffeetour/services/studio-rail';
import { StudioShellHarness } from 'worldcoffeetour/tests/harnesses/studio-shell.harness';
import {
  allowStudio,
  OWNER_PAGES,
  resetStudioAuthz,
} from 'worldcoffeetour/tests/helpers/studio-authz';

const JOE = { username: 'joe', name: 'Joe Gaudet', role: 'owner' } as const;
const BO = { username: 'bo', name: null, role: 'moderator' } as const;

module('Integration | Studio | shell', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    (this.owner as ApplicationInstance).setupRouter();
    allowStudio(...OWNER_PAGES);
  });
  hooks.afterEach(resetStudioAuthz);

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
    this.owner.lookup('service:studio-rail').mode = 'on';
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <ShellToolbarItems>
            <button type="button">New post</button>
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

  test('without the rail, the actions stay in the page', async function (assert) {
    this.owner.lookup('service:studio-rail').mode = 'off';
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}>
          <ShellToolbarItems>
            <button type="button">New post</button>
          </ShellToolbarItems>
        </StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.deepEqual(await shell.rail(), []);
    assert.strictEqual(await shell.page(), 'New post');
  });

  test('?rail=debug shows what the device tells the page', async function (assert) {
    const rail = this.owner.lookup('service:studio-rail');
    rail.debug = true;
    rail.numbers = { window: '466 × 678', safe: 'right 84 left 0' };
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.strictEqual(
      await shell.railDebug(),
      'window 466 × 678 safe right 84 left 0',
    );
  });

  test('no readout without ?rail=debug', async function (assert) {
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.strictEqual(await shell.railDebug(), null);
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
