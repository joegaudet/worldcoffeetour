import type { Unchecked, ValueAssertion } from '@harnessed-ts/should';

declare global {
  interface Function {
    readonly should: ValueAssertion<Unchecked>;
  }
}
