// The decisions of the server for the studio UI. server/app.ts puts them in the studio page, in
// the format of @benchdog-ts/authz. The UI only shows or hides controls with them: the server
// checks each request again. This module is in the studio chunk, so the reader pages do not
// load it.
import { AuthzClient, type DecisionsPayload } from '@benchdog-ts/authz';
import type { StudioUser } from '../server/users-store';

/** The JSON of a `<script type="application/json">` in the page, or null. */
const readJson = <T>(id: string): T | null => {
  const text = globalThis.document?.getElementById(id)?.textContent;
  return text ? (JSON.parse(text) as T) : null;
};

export const studioAuthz = new AuthzClient(
  readJson<DecisionsPayload>('benchdog-authz') ?? {
    principal: null,
    decisions: {},
  },
);

/** `{{#if (can "read" "user")}}`: the decision of the server for a kind. No decision is no. */
export const can = (action: string, kind: string): boolean =>
  studioAuthz.can(action, kind);

/** The signed-in user (server/app.ts), or null for the bearer token. */
export const currentUser = (): StudioUser | null =>
  readJson<StudioUser>('studio-user');
