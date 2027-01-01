// The tick of a photo that the hand feels. Android has `navigator.vibrate`. Safari has not: there
// only a native switch ticks, and from iOS 26.5 only when the finger itself taps it or its label,
// not on a `click()` of a script. So on an iPhone the shutter has such a label over it.
import { modifier } from 'ember-modifier';

/** Whether the tick needs a switch under the finger: Safari on iOS. */
export const ticksBySwitch = () =>
  typeof navigator !== 'undefined' &&
  !('vibrate' in navigator) &&
  'switch' in HTMLInputElement.prototype;

/** Makes a checkbox a native switch. The types of Glint do not have the attribute. */
export const asSwitch = modifier((input: HTMLInputElement) =>
  input.setAttribute('switch', ''),
);

/** One short tick, where the browser has the Vibration API. Else nothing. */
export const tick = () => {
  if ('vibrate' in navigator) navigator.vibrate(15);
};
