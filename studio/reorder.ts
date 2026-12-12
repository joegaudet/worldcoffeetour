import { Machine, State, transition } from '@switchyard-ts/core';
import { modifier } from 'ember-modifier';

/** The list with the item at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

export class ReorderState extends State {
  declare private readonly brand: never;
  static Idle = ReorderState.of('idle');
  /** A finger has one item. */
  static Lifted = ReorderState.of('lifted');
}

/** A drag that moves one item of a list (the photos of a post). One item at a time. */
export class Reorder extends Machine<ReorderState> {
  from = -1;
  to = -1;
  /** The move of the last drop. Null when the item did not move. */
  last: { from: number; to: number } | null = null;

  @transition({ from: ReorderState.Idle, to: ReorderState.Lifted })
  lift(index: number) {
    this.from = this.to = index;
    this.last = null;
  }

  @transition({ from: ReorderState.Lifted })
  over(index: number) {
    this.to = index;
  }

  @transition({ from: ReorderState.Lifted, to: ReorderState.Idle })
  drop() {
    this.last = this.from === this.to ? null : { from: this.from, to: this.to };
    this.from = this.to = -1;
  }

  @transition({ from: ReorderState.Lifted, to: ReorderState.Idle })
  cancel() {
    this.from = this.to = -1;
  }
}

/**
 * The handle of an item: `{{reorderHandle machine index onMove}}`. A press lifts the item, a
 * drag goes over the item under the finger (an element with `data-reorder-index`), and the
 * release drops it. `onMove` gets the move, and `onChange` runs after each event, for the render.
 */
export const reorderHandle = modifier(
  (
    handle: HTMLElement,
    [machine, index, onMove, onChange]: [
      Reorder,
      number,
      (from: number, to: number) => void,
      (() => void)?,
    ],
  ) => {
    handle.style.touchAction = 'none';
    const down = (event: PointerEvent) => {
      if (!machine.can.lift) return;
      machine.lift(index);
      // The moves of the finger come to the handle, also when the finger is on a different photo.
      if (event.isTrusted) handle.setPointerCapture(event.pointerId);
      onChange?.();
    };
    const move = (event: PointerEvent) => {
      if (!machine.can.over) return;
      const under = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-reorder-index]');
      if (!under) return;
      machine.over(Number(under.dataset['reorderIndex']));
      onChange?.();
    };
    const up = () => {
      if (!machine.can.drop) return;
      machine.drop();
      onChange?.();
      if (machine.last) onMove(machine.last.from, machine.last.to);
    };
    const cancel = () => {
      if (machine.can.cancel) machine.cancel();
      onChange?.();
    };
    handle.addEventListener('pointerdown', down);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    return () => {
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', cancel);
    };
  },
);
