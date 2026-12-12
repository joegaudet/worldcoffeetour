import { module, test } from 'qunit';
import '@switchyard-ts/ember';
import {
  AskView,
  TellPhase,
  TellPhases,
  type TellFacts,
} from '../../../studio/tell-phases';

const NONE: TellFacts = {
  interview: true,
  questions: 0,
  answered: false,
  replies: 0,
  versions: 0,
};

/** A machine on facts that the test changes. */
function started(facts: Partial<TellFacts> = {}, patience = 5) {
  const now = { ...NONE, ...facts };
  const tell = new TellPhases(() => now, patience);
  tell.start();
  return { tell, now };
}

module('Unit | Studio | tell phases', function () {
  test('it starts at Talk', function (assert) {
    const { tell } = started();
    assert.true(tell.matches(TellPhase.Talk));
    tell.stop();
  });

  test('Ask stays shut with no interview', function (assert) {
    const { tell } = started({ interview: false });
    assert.false(tell.go('ask'));
    assert.true(tell.matches(TellPhase.Talk));
    assert.deepEqual(
      tell.tabs.map((t) => t.id),
      ['talk', 'suggest', 'direct'],
    );
    tell.stop();
  });

  test('Ask waits for a question, then shows it', function (assert) {
    const { tell, now } = started();
    assert.true(tell.go('ask'));
    tell.request();
    assert.true(tell.matches(AskView.Waiting));
    tell.heard();
    assert.true(tell.matches(AskView.Waiting), 'no question yet');
    now.questions = 1;
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    tell.stop();
  });

  test('a return to Ask with a question shows the question', function (assert) {
    const { tell } = started({ questions: 2 });
    tell.go('ask');
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    tell.stop();
  });

  test('the next question waits for one more question', function (assert) {
    const { tell, now } = started({ questions: 1 });
    tell.go('ask');
    tell.heard();
    tell.request();
    tell.heard();
    assert.true(tell.matches(AskView.Waiting), 'the old question is not new');
    now.questions = 2;
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    tell.stop();
  });

  test('an answer with no new question ends the wait', function (assert) {
    const { tell, now } = started({ questions: 1 });
    tell.go('ask');
    tell.heard();
    tell.request();
    now.answered = true;
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    tell.stop();
  });

  test('a wait with no answer fails, and Try again waits again', async function (assert) {
    const { tell } = started();
    tell.go('ask');
    tell.request();
    await new Promise((done) => setTimeout(done, 40));
    assert.true(tell.matches(AskView.Failed));
    assert.strictEqual(tell.problem, 'Claude did not answer.');
    tell.retry();
    assert.true(tell.matches(AskView.Waiting));
    assert.strictEqual(tell.problem, '');
    tell.stop();
  });

  test('a refused message fails with its text; a late question still shows', function (assert) {
    const { tell, now } = started({}, 60_000);
    tell.go('ask');
    tell.request();
    tell.fail('The server refuses the token.');
    assert.true(tell.matches(AskView.Failed));
    assert.strictEqual(tell.problem, 'The server refuses the token.');
    now.questions = 1;
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    tell.stop();
  });

  test('What you liked, then one more question', function (assert) {
    const { tell } = started({ questions: 3 }, 60_000);
    tell.go('ask');
    tell.heard();
    tell.liked();
    assert.true(tell.matches(AskView.Liked));
    tell.request();
    assert.true(tell.matches(AskView.Waiting));
    tell.stop();
  });

  test('Suggest is always open; Direct needs a version', function (assert) {
    const { tell, now } = started({}, 60_000);
    assert.false(tell.go('direct'));
    assert.true(tell.go('suggest'));
    now.versions = 1;
    assert.true(tell.go('direct'));
    assert.true(tell.go('talk'));
    tell.stop();
  });

  test('the tabs say which phase shows, which are done and which are open', function (assert) {
    const { tell } = started({ questions: 1 }, 60_000);
    tell.go('suggest');
    assert.deepEqual(
      tell.tabs.map((t) => [t.n, t.id, t.current, t.done, t.open]),
      [
        [1, 'talk', false, true, true],
        [2, 'ask', false, true, true],
        [3, 'suggest', true, false, true],
        [4, 'direct', false, false, false],
      ],
    );
    tell.stop();
  });

  test('after an answer of Joe, Claude thinks until its reply ends', function (assert) {
    const { tell, now } = started({ questions: 1, replies: 1 });
    tell.go('ask');
    tell.heard();
    assert.false(tell.thinking);
    tell.answer();
    assert.true(tell.matches(AskView.Thinking));
    assert.true(tell.thinking);
    tell.heard();
    assert.true(tell.matches(AskView.Thinking), 'no reply ended yet');
    now.replies = 2;
    tell.heard();
    assert.true(tell.matches(AskView.Question));
    assert.false(tell.thinking);
    tell.stop();
  });

  test('Claude thinks while the page waits for a question', function (assert) {
    const { tell } = started();
    tell.go('ask');
    tell.request();
    assert.true(tell.thinking);
    tell.stop();
  });

  test('when no reply comes to an answer, the question shows again with no problem', async function (assert) {
    const { tell } = started({ questions: 1, replies: 1 }, 5);
    tell.go('ask');
    tell.heard();
    tell.answer();
    await new Promise((done) => setTimeout(done, 40));
    assert.true(tell.matches(AskView.Question));
    assert.strictEqual(tell.problem, '');
    tell.stop();
  });
});
