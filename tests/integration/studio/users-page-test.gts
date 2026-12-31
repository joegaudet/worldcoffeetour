import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import UsersPage from '../../../studio/users-page';
import type { StudioUser } from '../../../server/users-store';
import type { NewStudioUser, UserResult } from '../../../studio/types';
import { StudioUsersHarness } from 'worldcoffeetour/tests/harnesses/studio-users.harness';

const user = (username: string, role: StudioUser['role']): StudioUser => ({
  id: `id-${username}`,
  username,
  name: null,
  role,
  createdAt: '2026-12-09T00:00:00.000Z',
});
const USERS = [user('joe', 'owner'), user('ana', 'editor')];

module('Integration | Studio | users page', function (hooks) {
  setupRenderingTest(hooks);

  test('it lists the users with their roles', async function () {
    const no = () => Promise.resolve<UserResult>({ ok: false, message: 'no' });
    await render(
      <template>
        <UsersPage
          @users={{USERS}}
          @onAdd={{no}}
          @onRole={{no}}
          @onRemove={{no}}
        />
      </template>,
    );
    const page = new StudioUsersHarness(ember());
    await page.users.should.eql(['joe owner', 'ana editor']);
  });

  test('the owner adds a user with a role and a first password', async function (assert) {
    const added: NewStudioUser[] = [];
    const add = (input: NewStudioUser) => {
      added.push(input);
      return Promise.resolve<UserResult>({
        ok: true,
        user: { ...user(input.username, input.role), name: input.name },
      });
    };
    const no = () => Promise.resolve<UserResult>({ ok: false, message: 'no' });
    await render(
      <template>
        <UsersPage
          @users={{USERS}}
          @onAdd={{add}}
          @onRole={{no}}
          @onRemove={{no}}
        />
      </template>,
    );
    const page = new StudioUsersHarness(ember());
    await page.add({
      username: 'bo',
      name: 'Bo',
      role: 'moderator',
      password: 'a password of the team',
    });
    assert.deepEqual(added, [
      {
        username: 'bo',
        name: 'Bo',
        role: 'moderator',
        password: 'a password of the team',
      },
    ]);
    await page.users.should.eql(['joe owner', 'ana editor', 'bo moderator']);
    await page.status.should.equal(
      'Added bo. Send them the password: the studio does not.',
    );
  });

  test('a role change and a remove go to the server, and a refusal shows', async function (assert) {
    const calls: string[] = [];
    const setRole = (id: string, role: string) => {
      calls.push(`${id} ${role}`);
      return Promise.resolve<UserResult>({
        ok: false,
        message: 'The studio needs one owner at least.',
      });
    };
    const remove = (id: string) => {
      calls.push(`remove ${id}`);
      return Promise.resolve<UserResult>({ ok: true, user: USERS[1]! });
    };
    const no = () => Promise.resolve<UserResult>({ ok: false, message: 'no' });
    await render(
      <template>
        <UsersPage
          @users={{USERS}}
          @onAdd={{no}}
          @onRole={{setRole}}
          @onRemove={{remove}}
        />
      </template>,
    );
    const page = new StudioUsersHarness(ember());
    await page.setRole('joe', 'editor');
    await page.status.should.equal('The studio needs one owner at least.');
    assert.strictEqual(await page.roleOf('joe'), 'owner');
    await page.askToRemove('ana');
    await page.users.should.eql(['joe owner', 'ana editor']);
    await page.confirmRemove('ana');
    await page.users.should.eql(['joe owner']);
    assert.deepEqual(calls, ['id-joe editor', 'remove id-ana']);
  });
});
