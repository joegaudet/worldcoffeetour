import type { PostList, PostRow, PostStatus } from '../server/posts-store';

/** One post of the studio list: the row and what it still needs (server/studio-api.ts). */
export type StudioPost = PostRow & { needs: string[] };
export type StudioPostList = Omit<PostList, 'posts'> & { posts: StudioPost[] };
/** The status filter of the list: one status, or all. */
export type StatusFilter = 'all' | PostStatus;

/** One post in the editor (GET /studio/api/posts/:id). */
export type StudioPostDetail = import('../server/posts-store').PostDetail & {
  needs: string[];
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
