import { modifier } from 'ember-modifier';

/**
 * A press and hold: `start` when the finger or the mouse goes down, `end` when it comes up or the
 * press is cancelled. The shutter (hold for a clip) and the microphone (hold to talk) need the
 * down event: the gesture is the hold itself. The element keeps its `click` for the keyboard.
 */
export const hold = modifier(
  (element: HTMLElement, [start, end]: [() => void, () => void]) => {
    const down = (event: PointerEvent) => {
      element.setPointerCapture?.(event.pointerId);
      start();
    };
    // No "Save image" or text menu on a long press (iOS).
    const menu = (event: Event) => event.preventDefault();
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
    element.addEventListener('contextmenu', menu);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointerup', end);
      element.removeEventListener('pointercancel', end);
      element.removeEventListener('contextmenu', menu);
    };
  },
);
