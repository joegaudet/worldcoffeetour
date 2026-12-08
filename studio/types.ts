import type { PostList, PostRow, PostStatus } from '../server/posts-store';

/** One post of the studio list: the row and what it still needs (server/studio-api.ts). */
export type StudioPost = PostRow & { needs: string[] };
export type StudioPostList = Omit<PostList, 'posts'> & { posts: StudioPost[] };
/** The status filter of the list: one status, or all. */
export type StatusFilter = 'all' | PostStatus;
