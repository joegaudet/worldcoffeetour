// The roles of the studio and what each role can do, for @benchdog-ts/authz. The users table
// keeps one role for each user, and the role goes into the principal as a claim role. The
// policy is in code, so there is no grant store.
import { createAuthz, memoryEngine } from '@benchdog-ts/authz';
import type { Check, Policy, Resource, TracerLike } from '@benchdog-ts/authz';

export const ROLES = ['owner', 'editor', 'moderator'] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (r: unknown): r is Role =>
  (ROLES as readonly unknown[]).includes(r);

/**
 * A permission is `<kind>.<action>`. The kinds are post, cafe, comment, instagram and user.
 * The editor role does not have `post.update` or `post.publish`: the rule `editor-own-post`
 * gives them for some posts only.
 */
export const POLICY: Policy = {
  roles: {
    owner: { permissions: ['*'], description: 'All of the studio.' },
    editor: {
      permissions: ['post.read', 'post.create', 'cafe.*', 'instagram.sync'],
      description: 'Posts, cafes, photos and the Instagram sync.',
    },
    moderator: {
      permissions: ['comment.*'],
      description: 'The comments of the readers only.',
    },
    // The bearer token of the review skill and other scripts. It is not a user role.
    service: {
      permissions: ['post.*', 'cafe.*', 'instagram.sync'],
      description: 'Posts, cafes and the Instagram sync, for scripts.',
    },
  },
  rules: [
    {
      // An editor changes a post (its fields, photos, voice takes, cafe and status), deletes it
      // and publishes it when the editor made the post, or when the post is a draft with no author
      // that the Instagram sync or the review skill made. An editor can take such a draft. The
      // posts of a removed user go to the owner who removed the user (server/studio-api.ts), so
      // they do not become free.
      name: 'editor-own-post',
      effect: 'allow',
      permissions: ['post.update', 'post.publish', 'post.delete'],
      when: {
        and: [
          { in: ['editor', { ref: 'principal.roles' }] },
          {
            or: [
              {
                eq: [
                  { ref: 'resource.attributes.created_by' },
                  { ref: 'principal.id' },
                ],
              },
              {
                and: [
                  { eq: [{ ref: 'resource.attributes.status' }, 'draft'] },
                  { eq: [{ ref: 'resource.attributes.created_by' }, null] },
                  {
                    in: [
                      { ref: 'resource.attributes.source' },
                      ['sync', 'skill'],
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  ],
};

/**
 * The decisions for each kind that the studio page gets (the `can` checks of the UI). A post
 * button uses the `can` flags of its post (server/studio-api.ts), because of the rule.
 */
export const STUDIO_CHECKS: Check[] = (
  [
    ['read', 'post'],
    ['create', 'post'],
    ['update', 'post'],
    ['delete', 'post'],
    ['read', 'cafe'],
    ['create', 'cafe'],
    ['update', 'cafe'],
    ['read', 'comment'],
    ['update', 'comment'],
    ['sync', 'instagram'],
    ['read', 'user'],
    ['create', 'user'],
    ['update', 'user'],
    ['delete', 'user'],
  ] as const
).map(([action, kind]) => ({ action, resource: { kind, attributes: {} } }));

export const studioAuthz = (tracer?: TracerLike) =>
  createAuthz({ engine: memoryEngine(POLICY), ...(tracer ? { tracer } : {}) });

/** A post as an authz resource: the rule reads its status and its author. */
export const postResource = (post: {
  id: string;
  status: string;
  created_by: string | null;
  source: string;
}): Resource => ({
  kind: 'post',
  id: post.id,
  attributes: {
    status: post.status,
    created_by: post.created_by,
    source: post.source,
  },
});
