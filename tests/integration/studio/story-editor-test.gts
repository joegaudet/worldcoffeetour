import { module, test } from 'qunit';
import { setupRenderingTest } from 'worldcoffeetour/tests/helpers';
import { click, render, settled } from '@ember/test-helpers';
import { SchemaForm } from '@ember-formwright/json-schema';
import { ember } from '@harnessed-ts/ember';
import { configure, getConfig } from '@harnessed-ts/core';
import { EditorHarness } from '@dovetail-ts/test-support';
import StoryEditor from '../../../studio/story-editor';

module('Integration | Studio | story editor (Dovetail)', function (hooks) {
  setupRenderingTest(hooks);

  // The Dovetail harnesses find their elements by `data-test-*` ids. This app uses `data-testid`.
  let testIdAttribute = '';
  hooks.beforeEach(function () {
    testIdAttribute = getConfig().testIdAttribute;
    configure({ testIdAttribute: 'data-test-*' });
  });
  hooks.afterEach(function () {
    configure({ testIdAttribute });
  });

  test('it shows the Markdown of the story in the Dovetail editor', async function (assert) {
    const story = '## The cup\n\nA **bright** washed Gesha.';
    const noop = () => {};
    await render(
      <template>
        <StoryEditor
          @id="story"
          @name="story"
          @type="story"
          @value={{story}}
          @onChange={{noop}}
          @label="Story"
        />
      </template>,
    );
    const editor = new EditorHarness(ember()).first();
    await editor.content.should.contain('The cup');
    await editor.content.should.contain('A bright washed Gesha.');
    const content = document.querySelector(
      '[data-test-dovetail-editor-content]',
    );
    assert.strictEqual(
      content?.querySelector('h2')?.textContent,
      'The cup',
      'a heading',
    );
    assert.strictEqual(
      content?.querySelector('strong')?.textContent,
      'bright',
      'bold text',
    );
  });

  test('it gives the new story to onChange after an edit', async function (assert) {
    const changes: string[] = [];
    const onChange = (markdown: string) => changes.push(markdown);
    const story = 'A **bright** cup.';
    await render(
      <template>
        <StoryEditor
          @id="story"
          @name="story"
          @type="story"
          @value={{story}}
          @onChange={{onChange}}
          @label="Story"
        />
      </template>,
    );
    const editor = new EditorHarness(ember()).first();
    // The story goes into the document when its session starts: wait for it. type() replaces it.
    await editor.content.should.contain('bright cup.');
    await editor.type('Go early.');
    await settled();
    assert.strictEqual(changes.at(-1), 'Go early.');
  });

  test('an empty story starts empty, and does not call onChange before an edit', async function (assert) {
    const changes: string[] = [];
    const onChange = (markdown: string) => changes.push(markdown);
    await render(
      <template>
        <StoryEditor
          @id="story"
          @name="story"
          @type="story"
          @value={{null}}
          @onChange={{onChange}}
          @label="Story"
        />
      </template>,
    );
    await new EditorHarness(ember()).first().content.should.equal('');
    assert.deepEqual(changes, []);
  });

  test('it is the story field of a Formwright form, and the form saves its Markdown', async function (assert) {
    const schema = {
      type: 'object',
      properties: { title: { type: 'string' }, story: { type: 'string' } },
    };
    const model = { title: 'WIP Coffee', story: 'A **bright** cup.' };
    const saved: unknown[] = [];
    const onSubmit = (value: object) => {
      saved.push({ ...value });
    };
    await render(
      <template>
        <SchemaForm
          @schema={{schema}}
          @model={{model}}
          @onSubmit={{onSubmit}}
          as |s|
        >
          <s.Field @for="story" @label="Story" @control={{StoryEditor}} />
        </SchemaForm>
      </template>,
    );
    const editor = new EditorHarness(ember()).first();
    await editor.content.should.contain('bright cup.');
    await editor.type('Go early.');
    await click('button[type="submit"]');
    assert.deepEqual(saved, [{ title: 'WIP Coffee', story: 'Go early.' }]);
  });
});
