import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import { Reorder, ReorderState, moved } from '../../../studio/reorder';

module('Unit | Studio | reorder', function () {
  test('moved puts one item at a new place and keeps the others in order', function (assert) {
    assert.deepEqual(moved(['a', 'b', 'c', 'd'], 2, 0), ['c', 'a', 'b', 'd']);
    assert.deepEqual(moved(['a', 'b', 'c', 'd'], 0, 3), ['b', 'c', 'd', 'a']);
    assert.deepEqual(moved(['a', 'b', 'c'], 1, 1), ['a', 'b', 'c']);
  });

  test('an item is lifted, goes over a place, and the drop gives the move', function (assert) {
    const m = new Reorder();
    m.start();
    assert.true(m.matches(ReorderState.Idle));
    m.lift(2);
    assert.true(m.matches(ReorderState.Lifted));
    assert.strictEqual(m.from, 2);
    assert.strictEqual(m.to, 2);
    m.over(0);
    assert.strictEqual(m.to, 0);
    m.drop();
    assert.true(m.matches(ReorderState.Idle));
    assert.deepEqual(m.last, { from: 2, to: 0 });
    m.stop();
  });

  test('a drop at the same place is no move, and a cancel is no move', function (assert) {
    const m = new Reorder();
    m.start();
    m.lift(1);
    m.drop();
    assert.strictEqual(m.last, null);
    m.lift(1);
    m.over(2);
    m.cancel();
    assert.true(m.matches(ReorderState.Idle));
    assert.strictEqual(m.last, null);
    m.stop();
  });

  test('only a lifted item can go over a place or drop', function (assert) {
    const m = new Reorder();
    m.start();
    assert.false(m.can.over);
    assert.false(m.can.drop);
    m.lift(0);
    assert.false(m.can.lift, 'one item at a time');
    m.stop();
  });
});
