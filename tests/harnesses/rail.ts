import { click, settled } from '@ember/test-helpers';

/**
 * The rail of Joinery's shell on the iPhone Duo. It has one set of controls for the page, one
 * for the menu and one for a modal, and it shows only the set that is on (`data-on`). The
 * harnesses read that set from the DOM: a role query also finds the sets that are off.
 */
const ON = '[data-jn-shell-toolbar] [data-jn-rail-set][data-on]';

const nameOf = (control: Element) =>
  (control.getAttribute('aria-label') ?? control.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const controls = (kind: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`${ON} ${kind}`));

function find(kind: string, name: string): HTMLElement {
  const control = controls(kind).find((c) => nameOf(c) === name);
  if (!control)
    throw new Error(`The rail has no ${kind} with the name "${name}".`);
  return control;
}

/** The names of the buttons and the tabs of the set that shows, in order. Empty with no rail. */
export const railNames = () => controls('button').map(nameOf);

/** The tab that is chosen in the set that shows, or null. */
export const railChosen = () =>
  controls('[role="tab"][aria-selected="true"]').map(nameOf)[0] ?? null;

/** Whether a button (not a tab) of the set that shows can be pressed. */
export const railEnabled = (name: string) =>
  !find('button:not([role="tab"])', name).matches(':disabled');

/** Presses a button (not a tab) of the set that shows. */
export const pressRail = (name: string) =>
  click(find('button:not([role="tab"])', name));

/** Presses a tab of the set that shows. */
export const pressRailTab = (name: string) => click(find('[role="tab"]', name));

/**
 * One pointer event in the system strip, as the phone sends it, at a button of the rail (`dy`
 * px under its middle): for a hold or a drag. The target of the touch is the document.
 */
export function touchInStrip(name: string, type: string, dy = 0): void {
  const control = find('button', name);
  const { left, top, width, height } = control.getBoundingClientRect();
  document.documentElement.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerType: 'touch',
      pointerId: 7,
      clientX: left + width / 2,
      clientY: top + height / 2 + dy,
    }),
  );
}

/**
 * A tap in the system strip, as the phone sends it: the target of the touch is the document,
 * not the control, and the shell finds the control by its place.
 */
export async function tapInStrip(name: string): Promise<void> {
  const control = find('button', name);
  const { left, top, width, height } = control.getBoundingClientRect();
  const at = {
    bubbles: true,
    cancelable: true,
    pointerType: 'touch',
    clientX: left + width / 2,
    clientY: top + height / 2,
  };
  document.documentElement.dispatchEvent(new PointerEvent('pointerdown', at));
  document.documentElement.dispatchEvent(new PointerEvent('pointerup', at));
  await settled();
}
