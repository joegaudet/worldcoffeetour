import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import { MotionState, StudioMotion, motionOf } from '../../../studio/motion';

module('Unit | Studio | motion', function () {
  test('a list to its item is a push, and the item to its list is a pop', function (assert) {
    assert.strictEqual(motionOf('studio.index', 'studio.post'), 'push');
    assert.strictEqual(motionOf('studio.post', 'studio.index'), 'pop');
    assert.strictEqual(motionOf('studio.cafes', 'studio.cafe'), 'push');
    assert.strictEqual(motionOf('studio.cafe', 'studio.cafes'), 'pop');
  });

  test('an item to a different item is a swap', function (assert) {
    assert.strictEqual(motionOf('studio.post', 'studio.post'), 'swap');
    assert.strictEqual(motionOf('studio.cafe', 'studio.cafe'), 'swap');
  });

  test('a tab to a tab, a filter of a list and the first page have no motion', function (assert) {
    assert.strictEqual(motionOf('studio.index', 'studio.cafes'), undefined);
    assert.strictEqual(motionOf('studio.post', 'studio.cafes'), undefined);
    assert.strictEqual(motionOf('studio.index', 'studio.index'), undefined);
    assert.strictEqual(motionOf(undefined, 'studio.post'), undefined);
  });
});

module('Unit | Studio | motion machine', function () {
  test('a motion begins, the page changes, the picture moves, and the motion ends', function (assert) {
    const m = new StudioMotion();
    m.start();
    assert.true(m.matches(MotionState.Idle));
    m.begin('push');
    assert.true(m.matches(MotionState.Changing));
    assert.strictEqual(m.motion, 'push');
    m.changed();
    assert.true(m.matches(MotionState.Moving));
    m.ended();
    assert.true(m.matches(MotionState.Idle));
    assert.strictEqual(m.motion, undefined);
    m.stop();
  });

  test('while the page changes, no new motion begins: the route changes of that time are its own', function (assert) {
    const m = new StudioMotion();
    m.start();
    m.begin('push');
    assert.false(m.can.begin);
    assert.strictEqual(m.motion, 'push');
    m.stop();
  });

  test('a new motion cuts short a motion that moves', function (assert) {
    const m = new StudioMotion();
    m.start();
    m.begin('push');
    m.changed();
    assert.true(m.can.begin);
    m.begin('pop');
    assert.true(m.matches(MotionState.Changing));
    assert.strictEqual(m.motion, 'pop');
    m.stop();
  });

  test('a change that fails goes to the end with no move', function (assert) {
    const m = new StudioMotion();
    m.start();
    m.begin('swap');
    m.ended();
    assert.true(m.matches(MotionState.Idle));
    m.stop();
  });
});
