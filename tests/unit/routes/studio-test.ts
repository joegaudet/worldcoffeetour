import { module, test } from 'qunit';
import { setupTest } from 'worldcoffeetour/tests/helpers';
import type Transition from '@ember/routing/transition';
import type StudioRoute from 'worldcoffeetour/routes/studio';

type Studio = Parameters<StudioRoute['afterModel']>[0];

/** The studio module, with only the `can` of a role that reads these kinds. */
const studioThatReads = (...kinds: string[]) =>
  ({
    can: (action: string, kind: string) =>
      action === 'read' && kinds.includes(kind),
  }) as unknown as Studio;

const to = (name: string) => ({ to: { name } }) as unknown as Transition;

module('Unit | Route | studio', function (hooks) {
  setupTest(hooks);

  /** Where the guard sends a user with these kinds on this route, or null. */
  function guard(owner: unknown, route: string, ...kinds: string[]) {
    const studio = (owner as { lookup(n: string): StudioRoute }).lookup(
      'route:studio',
    );
    let went: string | null = null;
    Object.defineProperty(studio, 'router', {
      value: { replaceWith: (name: string) => (went = name) },
      configurable: true,
    });
    studio.afterModel(studioThatReads(...kinds), to(route));
    return went;
  }

  test('a moderator on the posts goes to the comments', function (assert) {
    assert.strictEqual(
      guard(this.owner, 'studio.index', 'comment'),
      'studio.comments',
    );
  });

  test('an editor on the comments or the users goes to the posts', function (assert) {
    assert.strictEqual(
      guard(this.owner, 'studio.comments', 'post', 'cafe'),
      'studio.index',
    );
    assert.strictEqual(
      guard(this.owner, 'studio.users', 'post', 'cafe'),
      'studio.index',
    );
  });

  test('a page that the role can read stays', function (assert) {
    assert.strictEqual(guard(this.owner, 'studio.post', 'post'), null);
    assert.strictEqual(guard(this.owner, 'studio.comments', 'comment'), null);
  });
});
