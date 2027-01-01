import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import AccountPage from '../../../studio/account-page';
import type { AccountResult } from '../../../studio/types';
import { StudioAccountHarness } from 'worldcoffeetour/tests/harnesses/studio-account.harness';

module('Integration | Studio | account page', function (hooks) {
  setupRenderingTest(hooks);

  test('a password change sends the current and the new password, and says what happened', async function (assert) {
    const calls: string[] = [];
    const change = (current: string, password: string) => {
      calls.push(`${current} -> ${password}`);
      return Promise.resolve<AccountResult>(
        current === 'right'
          ? { ok: true }
          : { ok: false, message: 'The current password is not correct.' },
      );
    };
    const everywhere = () => Promise.resolve<AccountResult>({ ok: true });
    await render(
      <template>
        <AccountPage
          @onChangePassword={{change}}
          @onSignOutEverywhere={{everywhere}}
        />
      </template>,
    );
    const page = new StudioAccountHarness(ember());
    await page.changePassword('wrong', 'a new long password');
    await page.status.should.equal('The current password is not correct.');
    await page.changePassword('right', 'a new long password');
    await page.status.should.equal(
      'Password changed. Your other devices are signed out.',
    );
    assert.deepEqual(calls, [
      'wrong -> a new long password',
      'right -> a new long password',
    ]);
  });

  test('sign out everywhere calls the server', async function (assert) {
    let called = 0;
    const change = () => Promise.resolve<AccountResult>({ ok: true });
    const everywhere = () => {
      called++;
      return Promise.resolve<AccountResult>({
        ok: false,
        message: 'The server answered 500.',
      });
    };
    await render(
      <template>
        <AccountPage
          @onChangePassword={{change}}
          @onSignOutEverywhere={{everywhere}}
        />
      </template>,
    );
    const page = new StudioAccountHarness(ember());
    await page.signOutEverywhere();
    assert.strictEqual(called, 1);
    await page.status.should.equal('The server answered 500.');
  });
});
