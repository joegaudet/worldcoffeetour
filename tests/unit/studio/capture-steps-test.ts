import { module, test } from 'qunit';
import {
  CaptureStep,
  CaptureSteps,
  type CaptureFacts,
} from '../../../studio/capture-steps';

const NOTHING: CaptureFacts = {
  shots: 0,
  rated: false,
  takes: 0,
  captioned: false,
};
const ALL: CaptureFacts = { shots: 1, rated: true, takes: 1, captioned: true };

module('Unit | Studio | capture steps', function () {
  test('it starts at Shoot', function (assert) {
    const steps = new CaptureSteps(() => NOTHING);
    assert.strictEqual(steps.state, CaptureStep.Shoot);
  });

  test('Talk stays locked with no photo and no clip, and says what it needs', function (assert) {
    const steps = new CaptureSteps(() => NOTHING);
    assert.false(steps.go('tell'));
    assert.strictEqual(steps.state, CaptureStep.Shoot);
    assert.deepEqual(steps.missingFor('tell'), ['a photo or a clip']);
  });

  test('Talk opens with one shot', function (assert) {
    const steps = new CaptureSteps(() => ({ ...NOTHING, shots: 1 }));
    assert.true(steps.go('tell'));
    assert.strictEqual(steps.state, CaptureStep.Tell);
    assert.deepEqual(steps.missingFor('tell'), []);
  });

  test('Post stays locked until the capture has a shot, a rating, a voice take and a caption', function (assert) {
    let facts: CaptureFacts = { ...NOTHING, shots: 1 };
    const steps = new CaptureSteps(() => facts);
    steps.go('tell');
    assert.false(steps.go('post'));
    assert.deepEqual(steps.missingFor('post'), [
      'a rating',
      'a voice take',
      'a caption',
    ]);
    facts = { ...facts, rated: true, takes: 1 };
    assert.false(steps.go('post'));
    assert.deepEqual(steps.missingFor('post'), ['a caption']);
    facts = ALL;
    assert.true(steps.go('post'));
    assert.strictEqual(steps.state, CaptureStep.Post);
  });

  test('Post does not open from Shoot in one step without all that it needs', function (assert) {
    const steps = new CaptureSteps(() => NOTHING);
    assert.false(steps.go('post'));
    assert.deepEqual(steps.missingFor('post'), [
      'a photo or a clip',
      'a rating',
      'a voice take',
      'a caption',
    ]);
  });

  test('Post opens from Shoot in one step when the capture has all', function (assert) {
    const steps = new CaptureSteps(() => ALL);
    assert.true(steps.go('post'));
  });

  test('a step before the one that shows is always open', function (assert) {
    let facts = ALL;
    const steps = new CaptureSteps(() => facts);
    steps.go('post');
    facts = NOTHING;
    assert.true(steps.go('tell'), 'back to Talk with nothing');
    assert.true(steps.go('shoot'), 'back to Shoot with nothing');
  });
});
