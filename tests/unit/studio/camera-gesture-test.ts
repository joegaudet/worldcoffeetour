import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import {
  DEAD_PX,
  DOUBLE_PX,
  ShutterGesture,
  ShutterState,
  ZoomWheel,
  ZoomWheelState,
  dragZoom,
  pinchZoom,
  zoomStops,
} from '../../../studio/camera-gesture';

const RANGE = { min: 0.5, max: 8 };
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function gesture(holdMs = 5) {
  const did: string[] = [];
  const m = new ShutterGesture(
    {
      photo: () => did.push('photo'),
      record: () => did.push('record'),
      stop: () => did.push('stop'),
      zoom: (by) => did.push(`zoom ${by.toFixed(2)}`),
    },
    holdMs,
  );
  m.start();
  return { m, did };
}

module('Unit | Studio | camera gesture', function () {
  test('dragZoom is logarithmic: the same distance doubles the zoom each time, in the range', function (assert) {
    assert.strictEqual(dragZoom(1, 0, RANGE), 1);
    assert.strictEqual(dragZoom(1, -DOUBLE_PX, RANGE), 2, 'up zooms in');
    assert.strictEqual(dragZoom(2, -DOUBLE_PX, RANGE), 4);
    assert.strictEqual(dragZoom(1, DOUBLE_PX, RANGE), 0.5, 'down zooms out');
    assert.strictEqual(dragZoom(4, -9999, RANGE), 8);
    assert.strictEqual(dragZoom(1, 9999, RANGE), 0.5);
  });

  test('pinchZoom follows the ratio of the fingers, in the range', function (assert) {
    assert.strictEqual(pinchZoom(1, 2, RANGE), 2);
    assert.strictEqual(pinchZoom(2, 0.5, RANGE), 1);
    assert.strictEqual(pinchZoom(4, 10, RANGE), 8);
  });

  test('zoomStops gives the one-tap stops that the camera has', function (assert) {
    assert.deepEqual(zoomStops(RANGE), [0.5, 1, 2]);
    assert.deepEqual(zoomStops({ min: 1, max: 4 }), [1, 2]);
    assert.deepEqual(zoomStops({ min: 1, max: 1.5 }), [1]);
  });

  test('a tap is a photo', function (assert) {
    const { m, did } = gesture(1000);
    m.press();
    assert.true(m.matches(ShutterState.Pressed));
    m.release();
    assert.true(m.matches(ShutterState.Idle));
    assert.deepEqual(did, ['photo']);
    m.stop();
  });

  test('a hold records a clip until the release', async function (assert) {
    const { m, did } = gesture();
    m.press();
    await wait(30);
    assert.true(m.matches(ShutterState.Clip));
    assert.deepEqual(did, ['record']);
    m.release();
    assert.true(m.matches(ShutterState.Idle));
    assert.deepEqual(did, ['record', 'stop']);
    m.stop();
  });

  test('a drag past the dead zone zooms; it is not a photo and not a clip', async function (assert) {
    const { m, did } = gesture(20);
    m.press();
    m.move(-(DEAD_PX - 1));
    assert.true(m.matches(ShutterState.Pressed), 'in the dead zone');
    assert.deepEqual(did, []);
    m.move(-(DEAD_PX + DOUBLE_PX));
    assert.true(m.matches(ShutterState.Zooming));
    assert.deepEqual(
      did,
      ['zoom 2.00'],
      'the dead zone is not part of the zoom',
    );
    await wait(50);
    assert.true(m.matches(ShutterState.Zooming), 'no clip after a drag');
    m.release();
    assert.deepEqual(did, ['zoom 2.00']);
    assert.true(m.matches(ShutterState.Idle));
    m.stop();
  });

  test('a drag while a clip records zooms, and the clip goes on', async function (assert) {
    const { m, did } = gesture();
    m.press();
    await wait(30);
    m.move(DEAD_PX + DOUBLE_PX);
    assert.true(m.matches(ShutterState.Clip));
    assert.deepEqual(did, ['record', 'zoom 0.50']);
    m.cancel();
    assert.deepEqual(did, ['record', 'zoom 0.50', 'stop']);
    m.stop();
  });

  test('the zoom wheel shows on a change and goes away after its time', async function (assert) {
    const wheel = new ZoomWheel(15);
    wheel.start();
    assert.true(wheel.matches(ZoomWheelState.Hidden));
    wheel.changed();
    assert.true(wheel.matches(ZoomWheelState.Shown));
    await wait(10);
    wheel.changed();
    await wait(10);
    assert.true(
      wheel.matches(ZoomWheelState.Shown),
      'a change starts the time again',
    );
    await wait(40);
    assert.true(wheel.matches(ZoomWheelState.Hidden));
    wheel.stop();
  });
});
