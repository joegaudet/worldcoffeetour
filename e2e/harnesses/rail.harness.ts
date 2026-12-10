import type { Page } from '@playwright/test';

/** The set of controls that the rail shows. The sets that are off stay in the DOM. */
const ON = '[data-jn-shell-toolbar] [data-jn-rail-set][data-on]';

/**
 * The rail of Joinery's shell on the iPhone Duo, in the system strip. It is not a component
 * harness: a touch in the strip has the document as its target, so `tap` sends the touch to the
 * document at the place of the control, as the phone does. A locator click cannot do that.
 */
export class RailHarness {
  constructor(private readonly page: Page) {}

  /** The names of the buttons and the tabs that show, from the top. */
  names(): Promise<string[]> {
    return this.page
      .locator(`${ON} button`)
      .evaluateAll((controls) =>
        controls.map((c) =>
          (c.getAttribute('aria-label') ?? c.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      );
  }

  /** The tab that is chosen, or null. */
  async chosen(): Promise<string | null> {
    const names = await this.page
      .locator(`${ON} [role="tab"][aria-selected="true"]`)
      .evaluateAll((tabs) =>
        tabs.map((c) =>
          (c.getAttribute('aria-label') ?? c.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      );
    return names[0] ?? null;
  }

  /** The tabs that are locked (dim), by name. */
  locked(): Promise<string[]> {
    return this.page
      .locator(`${ON} [data-jn-rail-tab][data-locked]`)
      .evaluateAll((tabs) =>
        tabs.map((c) =>
          (c.getAttribute('aria-label') ?? c.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        ),
      );
  }

  /** Whether each control that shows is in the strip, and is the top element at its place. */
  inStripAndOnTop(): Promise<boolean> {
    return this.page.locator(`${ON} button`).evaluateAll((controls) =>
      controls.every((c) => {
        const r = c.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const top = document.elementFromPoint(x, r.top + r.height / 2);
        return x > innerWidth - 84 && Boolean(top && c.contains(top));
      }),
    );
  }

  /** A tap in the strip at the control with this name, then the motion of the shell ends. */
  async tap(name: string): Promise<void> {
    const found = await this.page
      .locator(`${ON} button`)
      .evaluateAll((controls, wanted) => {
        const control = controls.find(
          (c) =>
            (c.getAttribute('aria-label') ?? c.textContent ?? '')
              .replace(/\s+/g, ' ')
              .trim() === wanted,
        );
        if (!control) return false;
        const r = control.getBoundingClientRect();
        const at = {
          bubbles: true,
          cancelable: true,
          pointerType: 'touch',
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        };
        document.documentElement.dispatchEvent(
          new PointerEvent('pointerdown', at),
        );
        document.documentElement.dispatchEvent(
          new PointerEvent('pointerup', at),
        );
        return true;
      }, name);
    if (!found)
      throw new Error(`The rail has no control with the name "${name}".`);
  }

  /** The line of the readout at the end of the page. */
  async readout(): Promise<string> {
    return (
      (await this.page.locator('[data-testid="rail-readout"]').textContent()) ??
      ''
    );
  }
}
