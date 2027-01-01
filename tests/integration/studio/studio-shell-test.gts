import { module, test } from 'qunit';
import type ApplicationInstance from '@ember/application/instance';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import Service from '@ember/service';
import type Owner from '@ember/owner';
import type RouterService from '@ember/routing/router-service';
import { ember } from '@harnessed-ts/ember';
import StudioShell from '../../../studio/studio-shell';
import StudioCrumbs from '../../../studio/studio-crumbs';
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
/** The installed app on a phone with no strip: the controls float on the page. */
const PHONE = {
  ...DUO,
  outerWidth: 390,
  outerHeight: 844,
  innerWidth: 390,
  innerHeight: 844,
  screenWidth: 390,
  screenHeight: 844,
};

/** A capture service that only counts: the real one makes a draft on the server. */
function stubCapture(owner: Owner) {
  const captures = { started: 0 };
  owner.register(
    'service:studio-capture',
    class extends Service {
      start = () => captures.started++;
    },
  );
  return captures;
}

/** Makes `current` the active route, and gives the routes that the shell goes to. */
function stubRouter(owner: Owner, current: string): string[] {
  const went: string[] = [];
  const router = owner.lookup('service:router');
  router.isActive = (route: string) => route === current;
  router.transitionTo = ((route: string) =>
    went.push(route)) as unknown as RouterService['transitionTo'];
  return went;
}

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
      'View the site',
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

  test('on the closed Duo the rail has the menu, the camera, then the tabs of the sections', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio(...OWNER_PAGES, 'create:post');
    stubRouter(this.owner, 'studio.cafes');
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}><p>The page</p></StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    assert.strictEqual(await shell.chrome(), 'rail');
    assert.deepEqual(await shell.rail(), [
      'Menu',
      'New at a cafe',
      'Posts',
      'Calendar',
      'Cafes',
      'Comments',
    ]);
    assert.strictEqual(await shell.railSection(), 'Cafes', 'the current route');
    assert.true(await shell.menuIsDock(), 'the phone is closed');
    assert.strictEqual(await shell.page(), 'The page');
  });

  test('on the closed Duo the camera of the rail starts a capture on each page', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio(...OWNER_PAGES, 'create:post');
    const captures = stubCapture(this.owner);
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.newCapture();
    assert.strictEqual(captures.started, 1);
  });

  test('on the closed Duo the camera and the tabs stay in their places while the menu is open', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio(...OWNER_PAGES, 'create:post');
    const captures = stubCapture(this.owner);
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.openMenu();
    assert.deepEqual(
      await shell.rail(),
      ['Menu', 'New at a cafe', 'Posts', 'Calendar', 'Cafes', 'Comments'],
      'the menu button, the camera directly under it, and the tabs',
    );
    await shell.newCapture();
    assert.strictEqual(captures.started, 1);
  });

  test('on the closed Duo the menu has no sections: the tabs of the rail have them', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio(...OWNER_PAGES, 'create:post');
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.openMenu();
    assert.strictEqual(await shell.menuName(), 'World Coffee Tour');
    assert.false(await shell.menuHasClose(), 'the rail has that button');
    assert.strictEqual(await shell.user(), 'joe Owner', 'the account');
    assert.deepEqual(await shell.menuRows(), [
      'Users',
      'Check Instagram',
      'View the site',
      'Password',
      'Passkeys',
      'Sign out',
    ]);
  });

  test('on the closed Duo "Check Instagram" of the menu runs the sync and shows its answer', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    this.owner.register(
      'service:studio-instagram',
      class extends Service {
        check = () =>
          Promise.resolve({ ok: false as const, message: 'No token.' });
      },
    );
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.openMenu();
    await shell.checkInstagram();
    assert.strictEqual(await shell.menuMessage(), 'No token.');
  });

  test('on the closed Duo a page that is pushed over a list has Back in the place of the menu button', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio(...OWNER_PAGES, 'create:post');
    let went = 0;
    this.owner.lookup('service:studio-crumbs').back = {
      label: 'Back to Posts',
      go: () => went++,
    };
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    assert.deepEqual(await shell.rail(), [
      'Back to Posts',
      'New at a cafe',
      'Posts',
      'Calendar',
      'Cafes',
      'Comments',
    ]);
    await shell.back('Back to Posts');
    assert.strictEqual(went, 1);
  });

  test('on the closed Duo a press on a tab goes to the route of that section', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    const went = stubRouter(this.owner, 'studio.index');
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.goToSection('Cafes');
    assert.deepEqual(went, ['studio.cafes']);
  });

  test('on the closed Duo the rail has only the sections that the user can read, and no camera without the right to create a post', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = DUO;
    allowStudio('read:comment');
    await render(
      <template><StudioShell @pending={{0}} @user={{BO}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    assert.deepEqual(await shell.rail(), ['Menu', 'Comments']);
  });

  test('on a phone with no strip the camera floats, with no tabs and the usual menu icon', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = PHONE;
    allowStudio(...OWNER_PAGES, 'create:post');
    await render(
      <template><StudioShell @pending={{0}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    assert.strictEqual(await shell.chrome(), 'floating');
    assert.deepEqual(await shell.rail(), ['Menu', 'New at a cafe']);
    assert.false(await shell.menuIsDock());
  });

  test('on a phone with no strip the menu has the sections too: a phone has no tabs', async function (assert) {
    globalThis.JOINERY_DEVICE_POSTURE = PHONE;
    allowStudio(...OWNER_PAGES, 'create:post');
    await render(
      <template><StudioShell @pending={{2}} @user={{JOE}} /></template>,
    );
    const shell = new StudioShellHarness(ember());
    await settled();
    await shell.openMenu();
    assert.strictEqual(await shell.menuName(), 'World Coffee Tour');
    assert.true(await shell.menuHasClose(), 'a phone has no rail');
    assert.deepEqual(await shell.menuRows(), [
      'Posts',
      'Calendar',
      'Cafes',
      'Comments 2',
      'Users',
      'Check Instagram',
      'View the site',
      'Password',
      'Passkeys',
      'Sign out',
    ]);
  });

  test('on a desktop there is no rail, no camera of the shell and no tabs', async function (assert) {
    allowStudio(...OWNER_PAGES, 'create:post');
    await render(
      <template>
        <StudioShell @pending={{0}} @user={{JOE}}><p>The page</p></StudioShell>
      </template>,
    );
    const shell = new StudioShellHarness(ember());
    assert.strictEqual(await shell.chrome(), 'bar');
    assert.deepEqual(await shell.rail(), []);
    assert.strictEqual(await shell.mainControls(), 0);
    assert.strictEqual(await shell.page(), 'The page');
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
      'View the site',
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
    await shell.links.should.eql(['Comments 2', 'View the site']);
    await shell.user.should.equal('bo Moderator');
  });
});
