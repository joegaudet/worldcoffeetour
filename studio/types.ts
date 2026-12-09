import type { PostList, PostRow, PostStatus } from '../server/posts-store';

/** One post of the studio list: the row and what it still needs (server/studio-api.ts). */
export type StudioPost = PostRow & { needs: string[] };
export type StudioPostList = Omit<PostList, 'posts'> & { posts: StudioPost[] };
/** The status filter of the list: one status, or all. */
export type StatusFilter = 'all' | PostStatus;

/** One post in the editor (GET /studio/api/posts/:id). */
export type StudioPostDetail = import('../server/posts-store').PostDetail & {
  needs: string[];
  /** What the signed-in user can do with this post (server/studio-policy.ts). */
  can: { update: boolean; publish: boolean; delete: boolean };
};

/** The answer of a save or a status change, for the post page. */
export type PostResult =
  { ok: true; post: StudioPostDetail } | { ok: false; message: string };

/** The answer of a cafe save, for the cafe page. */
export type CafeResult =
  | { ok: true; cafe: import('../server/posts-store').CafeDetail }
  | { ok: false; message: string };

/** The moderation lists of the comments page (GET /studio/api/comments). */
export interface StudioComments {
  pending: import('../server/community-store').StudioComment[];
  approved: import('../server/community-store').StudioComment[];
  suggestions: import('../server/community-store').Suggestion[];
}

/** The form of a new user on the users page (POST /studio/api/users). */
export interface NewStudioUser {
  username: string;
  name: string | null;
  role: import('../server/studio-policy').Role;
  password: string;
}

/** The answer of a user change, for the users page. */
export type UserResult =
  | { ok: true; user: import('../server/users-store').StudioUser }
  | { ok: false; message: string };

/** The answer of a password change or a sign-out everywhere, for the account page. */
export type AccountResult = { ok: true } | { ok: false; message: string };
