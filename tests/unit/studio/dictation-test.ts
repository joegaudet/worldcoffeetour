import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import { Dictation, DictationState } from '../../../studio/dictation';

const started = () => {
  const m = new Dictation();
  m.start();
  return m;
};

module('Unit | Studio | dictation machine', function () {
  test('a field listens, the words are written, and the dictation is idle again', function (assert) {
    const m = started();
    assert.true(m.matches(DictationState.Idle));
    m.listen('caption');
    assert.true(m.matches(DictationState.Listening));
    assert.strictEqual(m.field, 'caption');
    m.stopListening();
    assert.true(m.matches(DictationState.Writing));
    m.wrote();
    assert.true(m.matches(DictationState.Idle));
    assert.strictEqual(m.field, null);
    m.stop();
  });

  test('one field listens at a time', function (assert) {
    const m = started();
    m.listen('caption');
    assert.false(m.can.listen, 'a second field cannot start');
    m.listen('story');
    assert.strictEqual(m.field, 'caption');
    m.stop();
  });

  test('no microphone, or no text from the server, is a failure with its message', function (assert) {
    const m = started();
    m.listen('story');
    m.fail('The microphone is not available.');
    assert.true(m.matches(DictationState.Failed));
    assert.strictEqual(m.message, 'The microphone is not available.');
    assert.strictEqual(m.field, 'story', 'the message shows at its field');
    m.listen('story');
    assert.true(
      m.matches(DictationState.Listening),
      'a new try starts from a failure',
    );
    assert.strictEqual(m.message, '');
    m.stopListening();
    m.fail('The server answered 502.');
    assert.true(m.matches(DictationState.Failed));
    m.stop();
  });

  test('a cancel while the field listens writes nothing', function (assert) {
    const m = started();
    m.listen('notes');
    m.cancel();
    assert.true(m.matches(DictationState.Idle));
    assert.strictEqual(m.field, null);
    m.stop();
  });
});
