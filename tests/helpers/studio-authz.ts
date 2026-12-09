import { studioAuthz } from '../../studio/authz';

/**
 * The decisions of the server for the studio UI in a test, as the server puts them in the page
 * (server/app.ts). A decision that the list leaves out is no.
 */
export function allowStudio(...keys: string[]): void {
  studioAuthz.set({
    principal: { id: 'u-test', kind: 'user', roles: [] },
    decisions: Object.fromEntries(keys.map((k) => [k, true])),
  });
}

/** What the owner can see: all the pages of the studio. */
export const OWNER_PAGES = [
  'read:post',
  'read:cafe',
  'read:comment',
  'read:user',
];

export function resetStudioAuthz(): void {
  studioAuthz.set({ principal: null, decisions: {} });
}
