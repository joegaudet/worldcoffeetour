import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import {
  MAX_SPEED,
  REST_SPEED,
  Spin,
  SpinState,
  coast,
  flick,
} from 'worldcoffeetour/utils/spin';

module('Unit | Utility | spin', function () {
  test('coast moves the drum and slows it; it rests in the end', function (assert) {
    let at = { position: 0, speed: 8 };
    const first = coast(at, 0.016, 100);
    assert.true(first.position > 0, 'it moves');
    assert.true(first.speed < 8, 'it slows');
    for (let i = 0; i < 2000 && Math.abs(at.speed) > REST_SPEED; i++)
      at = coast(at, 0.016, 100);
    assert.true(Math.abs(at.speed) <= REST_SPEED, 'it rests');
    assert.true(
      at.position > 3,
      'a fast flick goes past more than three cards',
    );
  });

  test('coast stops at each end of the drum', function (assert) {
    assert.deepEqual(coast({ position: 1.9, speed: 20 }, 0.1, 2), {
      position: 2,
      speed: 0,
    });
    assert.deepEqual(coast({ position: 0.1, speed: -20 }, 0.1, 2), {
      position: 0,
      speed: 0,
    });
  });

  test('flick gives the speed of the release: none after a pause, and never more than the limit', function (assert) {
    assert.strictEqual(flick(0.5, 0.05, 0.2), 0, 'the finger paused');
    assert.strictEqual(flick(0.5, 0.1, 0.01), 5);
    assert.strictEqual(flick(5, 0.001, 0), MAX_SPEED);
    assert.strictEqual(flick(-5, 0.001, 0), -MAX_SPEED);
  });

  test('the drum is held, then let go, then rests; a tap does not spin it', function (assert) {
    const m = new Spin();
    m.start();
    m.grab();
    assert.true(m.matches(SpinState.Held));
    m.release();
    assert.true(m.matches(SpinState.Coasting));
    m.nudge();
    assert.true(m.matches(SpinState.Coasting), 'the wheel keeps it in motion');
    m.rest();
    assert.true(m.matches(SpinState.Idle));
    m.nudge();
    assert.true(m.matches(SpinState.Coasting), 'the wheel starts it');
    m.rest();
    m.grab();
    m.tap();
    assert.true(m.matches(SpinState.Idle));
    assert.false(m.can.release);
    m.stop();
  });
});
