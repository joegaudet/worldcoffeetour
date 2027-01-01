import {
  ComponentHarness,
  createQuery,
  label,
  role,
  testId,
} from '@harnessed-ts/core';
import type { Query, Selector } from '@harnessed-ts/core';
import { host } from './host';
import {
  pressRail,
  pressRailTab,
  railChosen,
  railEnabled,
  railNames,
} from './rail';

/** The cafe capture page of the studio (studio/capture-page.gts). */
export const StudioCaptureHarness = host(
  testId('studio-capture'),
  class StudioCaptureHarness extends ComponentHarness {
    #q(selector: Selector, scope: Selector[] = []): Query {
      return createQuery(this._env, [...this._scope, ...scope], selector);
    }

    /** The buttons and the tabs of the capture in the rail of the iPhone Duo. Empty without a rail. */
    rail(): Promise<string[]> {
      return Promise.resolve(railNames());
    }

    /** The step tab that is chosen in the rail, or null. */
    railStep(): Promise<string | null> {
      return Promise.resolve(railChosen());
    }

    /** Presses a button of the rail: "Back", "Take photo", "Talk", "Stop", "Publish to Instagram and the site". */
    async pressRail(name: string): Promise<void> {
      await pressRail(name);
    }

    /** Presses a step tab of the rail: "Shoot", "Talk" or "Post". */
    async railTab(name: string): Promise<void> {
      await pressRailTab(name);
    }

    /** Whether a button of the rail can be pressed. */
    railCan(name: string): Promise<boolean> {
      return Promise.resolve(railEnabled(name));
    }

    /** Presses "Choose files" in the rail, and says if the file input of the camera opened. */
    async railChoosesFiles(): Promise<boolean> {
      const input = document.querySelector<HTMLInputElement>(
        '[data-testid="viewfinder"] input[type="file"]',
      );
      let opened = false;
      // No file dialog in a test: the click on the input is the proof.
      input?.addEventListener(
        'click',
        (event) => {
          opened = true;
          event.preventDefault();
        },
        { once: true },
      );
      await pressRail('Choose files');
      return opened;
    }

    /** The names of the items of the strip, in order ("Photo 1", "Clip 2, site only"). */
    async items(): Promise<string[]> {
      const items = this.#q(role('listitem'), [testId('capture-strip')]);
      const names: string[] = [];
      for (let i = 0; i < (await items.count()); i++)
        names.push((await items.nth(i).attribute('aria-label')) ?? '');
      return names;
    }

    /** The voice takes, as their text. */
    async takes(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-takes')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** Goes to a step: "Shoot", "Rate and tell" or "Post", with Next and Back. */
    async step(name: string): Promise<void> {
      const order = ['Shoot', 'Rate and tell', 'Post'];
      for (let i = 0; i < order.length; i++) {
        const at = order.indexOf(await this.currentStep());
        const to = order.indexOf(name);
        if (at === to) return;
        await this.#q(
          role('button', { name: at < to ? 'Next' : 'Back' }),
        ).click();
      }
    }

    /** The name of the step that shows now ("1 / 3 · Shoot" gives "Shoot"). */
    async currentStep(): Promise<string> {
      const text = await this.#q(testId('capture-step')).text();
      return text.split('·').pop()!.replace(/\s+/g, ' ').trim();
    }

    /** The name of the stack of shots ("3 shots"). */
    async stack(): Promise<string> {
      return (
        (await this.#q(testId('shot-stack')).attribute('aria-label')) ?? ''
      );
    }

    /** Opens the tray of the stack: the shots, and the library. */
    async openShots(): Promise<void> {
      await this.#q(testId('shot-stack')).click();
    }

    /** Whether the shutter of the page shows: studio.css hides it when the rail has one. */
    async shutterShows(): Promise<boolean> {
      return this.#q(testId('shutter')).isVisible();
    }

    /** Taps the shutter: a photo. */
    async shoot(): Promise<void> {
      await this.#q(testId('shutter')).click();
    }

    /** The one-tap zoom buttons of the camera. */
    async zoomStops(): Promise<string[]> {
      return (await this.#q(testId('zoom-stop')).texts()).map((t) => t.trim());
    }

    /** The zoom button that is on, or '' when the zoom is between two. */
    async zoomStop(): Promise<string> {
      const stops = this.#q(testId('zoom-stop'));
      for (let i = 0; i < (await stops.count()); i++)
        if ((await stops.nth(i).attribute('aria-pressed')) === 'true')
          return (await stops.nth(i).text()).trim();
      return '';
    }

    async zoomTo(stop: string): Promise<void> {
      await this.#q(role('button', { name: `Zoom ${stop}` })).click();
    }

    /** The zoom that the wheel shows. */
    async zoomReadout(): Promise<string> {
      return (await this.#q(testId('zoom-readout')).text()).trim();
    }

    /** The digital zoom of the preview, for a camera with no zoom of its own. */
    async previewScale(): Promise<string> {
      const style = await this.#q(label('Camera preview')).attribute('style');
      return /scale\([^)]*\)/.exec(style ?? '')?.[0] ?? '';
    }

    /** "Post later", then the time, then "Post later" again. */
    async postLater(at: string): Promise<void> {
      await this.#q(role('button', { name: 'Post later' })).click();
      await this.#q(label('Post after')).fill(at);
      await this.#q(role('button', { name: 'Post later' })).click();
    }

    /** The Instagram preview of the Post step: who, where, the slides and the caption. */
    async igPreview(): Promise<{
      where: string;
      slides: number;
      caption: string;
    }> {
      const scope = [testId('ig-preview')];
      const clean = (t: string) => t.replace(/\s+/g, ' ').trim();
      return {
        where: clean(await this.#q(testId('ig-where'), scope).text()),
        slides: await this.#q(testId('ig-slide'), scope).count(),
        caption: clean(await this.#q(testId('ig-caption'), scope).text()),
      };
    }

    async cancelLater(): Promise<void> {
      await this.#q(
        role('button', { name: 'Cancel the scheduled post' }),
      ).click();
    }

    async next(): Promise<void> {
      await this.#q(role('button', { name: 'Next' })).click();
    }

    /** Whether the ball of the microphone shows in the page. */
    async micShows(): Promise<boolean> {
      const ball = document.querySelector<HTMLElement>('.capture-mic');
      return Promise.resolve(Boolean(ball && ball.offsetWidth > 0));
    }

    /** Whether the ball of the microphone throbs (it records). */
    async micThrobs(): Promise<boolean> {
      const ball = document.querySelector('.capture-mic');
      return Promise.resolve(
        Boolean(
          ball && getComputedStyle(ball).animationName === 'capture-throb',
        ),
      );
    }

    /** Starts a voice take. */
    async talk(): Promise<void> {
      await this.#q(role('button', { name: 'Start a recording' })).click();
    }

    /** Stops the voice take. */
    async stopTalking(): Promise<void> {
      await this.#q(role('button', { name: 'Stop the recording' })).click();
    }

    /** Stops the countdown before the post. */
    async wait(): Promise<void> {
      await this.#q(role('button', { name: 'Wait, let me edit' })).click();
    }

    async transcribe(n: number): Promise<void> {
      await this.#q(role('button', { name: `Transcribe take ${n}` })).click();
    }

    /** What a take said: the text in its edit box. */
    async transcript(n: number): Promise<string> {
      return this.#q(
        role('textbox', { name: `What you said in take ${n}` }),
      ).inputValue();
    }

    /** What came out of a take: "Took out um ×1". */
    async fillerNote(n: number): Promise<string> {
      return (await this.#q(testId(`capture-fillers-${n}`)).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** Shows a take as it was said, with its fillers. */
    async putBack(n: number): Promise<void> {
      await this.#q(
        role('button', { name: `Put back the fillers of take ${n}` }),
      ).click();
    }

    /** The phase of the narration: "Talk", "Suggest" or "Direct". */
    async phase(): Promise<string> {
      return (await this.#q(testId('capture-phase')).text())
        .replace(/^\d+\s*/, '')
        .trim();
    }

    /** The names of the phases, in order ("Talk", "Ask", "Suggest", "Direct"). */
    async phases(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [
          role('list', { name: 'Narration' }),
        ]).texts()
      ).map((t) => t.replace(/^\d+\s*/, '').trim());
    }

    /** True while the open mic listens (its button reads "Stop listening"). */
    async listening(): Promise<boolean> {
      return (
        (await this.#q(role('button', { name: 'Stop listening' })).count()) ===
        1
      );
    }

    /** Taps the open mic to close it. */
    async stopListening(): Promise<void> {
      await this.#q(role('button', { name: 'Stop listening' })).click();
    }

    async askMe(): Promise<void> {
      await this.#q(role('button', { name: 'Ask me' })).click();
    }

    /** The style of the wave of the open mic: it has `--level` while the mic follows the voice. */
    async openMicWave(): Promise<string> {
      return (await this.#q(testId('open-mic-wave')).attribute('style')) ?? '';
    }

    /** The size of the open mic: "compact" in Ask, else "". */
    async openMicSize(): Promise<string> {
      return (await this.#q(testId('open-mic')).attribute('data-size')) ?? '';
    }

    /** True when the Skip and Next buttons of Ask stay at the bottom of the screen. */
    async askActionsPinned(): Promise<boolean> {
      return (
        (await this.#q(testId('ask-actions')).attribute('data-pinned')) !== null
      );
    }

    /** Why Ask failed, as the page shows it. */
    async askProblem(): Promise<string> {
      return (await this.#q(testId('ask-problem')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** Taps "Try again" of a failed Ask. */
    async retryAsk(): Promise<void> {
      await this.#q(role('button', { name: 'Try again' })).click();
    }

    /** The question of the Interviewer that shows now. */
    async question(): Promise<string> {
      return (
        await this.#q(role('heading'), [testId('ask-question')]).text()
      ).trim();
    }

    /** "Question 1 of 3". */
    async askCount(): Promise<string> {
      return (await this.#q(testId('capture-ask-count')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** Taps a chip of the question that shows. */
    async tapChip(label: string): Promise<void> {
      await this.#q(role('button', { name: label }), [
        testId('ask-question'),
      ]).click();
    }

    /** The lines of the interview, in order: "Claude: …", "You · tapped: …". */
    async askLog(): Promise<string[]> {
      const lines = this.#q(role('listitem'), [testId('ask-log')]);
      const texts: string[] = [];
      for (let i = 0; i < (await lines.count()); i++)
        texts.push((await lines.nth(i).attribute('data-line')) ?? '');
      return texts;
    }

    /** What Joe said last in the Ask phase, as the log shows it. */
    async said(): Promise<string> {
      const said = (await this.askLog()).filter((line) =>
        line.startsWith('You · said: '),
      );
      return (said.at(-1) ?? '').replace('You · said: ', '');
    }

    /** Types an answer in Ask and sends it with Enter. */
    async typeAnswer(text: string): Promise<void> {
      const field = this.#q(label('Type an answer'));
      await field.fill(text);
      await field.press('Enter');
    }

    async skip(): Promise<void> {
      await this.#q(role('button', { name: 'Skip' })).click();
    }

    async nextQuestion(): Promise<void> {
      await this.#q(role('button', { name: 'Next question' })).click();
    }

    /** The title of the screen (the first heading of level 2). */
    async heading(): Promise<string> {
      return (
        await this.#q(role('heading', { level: 2 }))
          .first()
          .text()
      ).trim();
    }

    async whatYouLiked(): Promise<void> {
      await this.#q(role('button', { name: 'See what you liked' })).click();
    }

    /** The likes of "What you liked": "text MARK · PHOTO". */
    async liked(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-liked')]).texts()
      ).map((t) =>
        t
          .replace(/\s+/g, ' ')
          .replace(/ Drop$/, '')
          .trim(),
      );
    }

    async dropLike(text: string): Promise<void> {
      await this.#q(role('button', { name: `Drop ${text}` })).click();
    }

    async oneMore(): Promise<void> {
      await this.#q(role('button', { name: 'One more' })).click();
    }

    /** "Suggest a caption and story". */
    async suggest(): Promise<void> {
      await this.#q(
        role('button', { name: 'Suggest a caption and story' }),
      ).click();
    }

    /** Drops the line of an edit that came from an answer (Suggest). */
    async dropEdit(n: number): Promise<void> {
      await this.#q(role('button', { name: `Drop edit ${n}` })).click();
    }

    async giveDirection(): Promise<void> {
      await this.#q(role('button', { name: 'Give direction' })).click();
    }

    /** Taps a quick direction: "More lively", "Shorter"… */
    async direct(name: string): Promise<void> {
      await this.#q(role('button', { name })).click();
    }

    /** The direction that the last version follows. */
    async direction(): Promise<string> {
      return (await this.#q(testId('capture-direction')).text()).trim();
    }

    async backVersion(): Promise<void> {
      await this.#q(role('button', { name: /^Back to version/ })).click();
    }

    /** Removes a shot in the tray: "photo 1", "clip 2". */
    async removeShot(name: string): Promise<void> {
      await this.#q(role('button', { name: `Remove ${name}` })).click();
    }

    /** Tries a failed upload again. */
    async retryUpload(): Promise<void> {
      await this.#q(role('button', { name: 'Retry' })).click();
    }

    /** Gives a failed upload up: "photo", "clip". */
    async dropUpload(name: string): Promise<void> {
      await this.#q(
        role('button', { name: `Remove the failed ${name}` }),
      ).click();
    }

    async undo(): Promise<void> {
      await this.#q(role('button', { name: 'Undo' })).click();
    }

    /** Corrects what a take said. */
    async editTranscript(n: number, text: string): Promise<void> {
      await this.#q(
        role('textbox', { name: `What you said in take ${n}` }),
      ).fill(text);
    }

    /** The label of the polish button: "Polish my narration", or "Polishing…" while it works. */
    async polishLabel(): Promise<string> {
      return (await this.#q(testId('capture-polish')).text()).trim();
    }

    /** The card that shows while the polish works: its title, timer and steps. */
    async polishProgress(): Promise<string> {
      return (await this.#q(testId('capture-polishing')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    /** The note under the narration ("Polishing in your voice…", an error). */
    async note(): Promise<string> {
      return (await this.#q(role('status')).text()).replace(/\s+/g, ' ').trim();
    }

    async polish(): Promise<void> {
      await this.#q(testId('capture-polish')).click();
    }

    /** The edits, one line each: "before → after". */
    async edits(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-edits')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    async reject(n: number): Promise<void> {
      await this.#q(role('button', { name: `Undo edit ${n}` })).click();
    }

    /** The failed checks and the tone notes. */
    async notes(): Promise<string[]> {
      return (
        await this.#q(role('listitem'), [testId('capture-notes')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    async value(label: string): Promise<string> {
      return this.#q(role('textbox', { name: label })).inputValue();
    }

    /** Taps a rating in the cups: "4 cups", "5+ cups". */
    async rate(rating: string): Promise<void> {
      await this.#q(role('radio', { name: rating }), [
        testId('capture-rating'),
      ]).click();
    }

    /** The step tabs of the rail that are locked (dim), by name. */
    lockedTabs(): Promise<string[]> {
      return Promise.resolve(
        Array.from(
          document.querySelectorAll(
            '[data-jn-rail-set][data-on] [data-jn-rail-tab][data-locked]',
          ),
        ).map((tab) =>
          (tab.getAttribute('aria-label') ?? tab.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      );
    }

    /** What the page says after a tap on a locked step. */
    async lockNote(): Promise<string> {
      return (await this.#q(testId('capture-lock')).text()).trim();
    }

    /** Whether the toast of a locked step shows. */
    async lockNoteShows(): Promise<boolean> {
      return (await this.#q(testId('capture-lock')).count()) > 0;
    }

    /** The error toast of the page. */
    /** The file names of the slides of the Instagram preview, in order. */
    async slides(): Promise<string[]> {
      const images = this.#q(testId('ig-slide-image'));
      const names: string[] = [];
      for (let i = 0; i < (await images.count()); i++)
        names.push(
          ((await images.nth(i).attribute('src')) ?? '').split('/').pop()!,
        );
      return names;
    }

    /** What the Post step said last to a screen reader about the order. */
    async slideSaid(): Promise<string> {
      return (await this.#q(testId('slide-said')).text()).trim();
    }

    async errorToast(): Promise<string> {
      return (await this.#q(testId('capture-error')).text()).trim();
    }

    /** Presses the close button of the toast that shows. */
    async closeToast(): Promise<void> {
      await this.#q(role('button', { name: 'Close toast' })).click();
    }

    /** Presses "Write it yourself": the caption and the story with no polish. */
    async writeIt(): Promise<void> {
      await this.#q(role('button', { name: 'Write it yourself' })).click();
    }

    /** The text of the Story field. */
    async story(): Promise<string> {
      return await this.#q(role('textbox', { name: 'Story' })).inputValue();
    }

    async typeCaption(text: string): Promise<void> {
      await this.#q(role('textbox', { name: 'Caption' })).fill(text);
    }

    /** Taps in the caption, and types nothing. */
    async touchCaption(): Promise<void> {
      await this.#q(role('textbox', { name: 'Caption' })).click();
    }

    async saveText(): Promise<void> {
      await this.#q(role('button', { name: 'Save draft' })).click();
    }

    /** The buttons of the Post step's group, in order. */
    async postActions(): Promise<string[]> {
      return (
        await this.#q(role('button'), [testId('capture-post-actions')]).texts()
      ).map((t) => t.replace(/\s+/g, ' ').trim());
    }

    /** Delete, then "Delete for good". */
    async deletePost(): Promise<void> {
      await this.#q(role('button', { name: 'Delete' }), [
        testId('capture-post-actions'),
      ]).click();
      await this.#q(role('button', { name: 'Delete for good' })).click();
    }

    async canPublish(): Promise<boolean> {
      return this.#q(
        role('button', { name: 'Publish to Instagram and the site' }),
      ).isEnabled();
    }

    async canPostLater(): Promise<boolean> {
      return this.#q(role('button', { name: 'Post later' })).isEnabled();
    }

    async publish(): Promise<void> {
      await this.#q(
        role('button', { name: 'Publish to Instagram and the site' }),
      ).click();
    }

    async status(): Promise<string> {
      return (await this.#q(testId('capture-status')).text())
        .replace(/\s+/g, ' ')
        .trim();
    }

    async permalink(): Promise<string | null> {
      return this.#q(role('link', { name: 'See it on Instagram' })).attribute(
        'href',
      );
    }
  },
);
