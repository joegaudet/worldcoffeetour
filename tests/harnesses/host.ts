import { Harness } from '@harnessed-ts/core';
import type { Selector } from '@harnessed-ts/core';

/**
 * `@Harness({ host })` as a call. The app's TypeScript uses the legacy decorators of Ember, and
 * Harnessed uses TC39 decorators, so the harness files here use no decorator syntax.
 */
export function host<T extends abstract new (...args: never[]) => unknown>(
  selector: Selector,
  harness: T,
): T {
  return Harness({ host: selector })(harness, {
    kind: 'class',
    name: harness.name,
  } as ClassDecoratorContext);
}
