// The contract of the Ask phase, shared by the server (the Interviewer agent and its tools) and
// the studio (the Ask screen). Plan: ~/dev/worldcoffeetour-ask-design/PLAN.txt.

/** Where the studio reaches the Foreman routes of the Interviewer. */
export const FOREMAN_BASE = '/studio/foreman';

/** The name of the Foreman agent that runs the interview. */
export const INTERVIEWER = 'interviewer';

/** One Foreman session for each draft. */
export const interviewRoom = (postId: string) => `capture:${postId}`;

/** A thing that Joe confirmed: by a tap on a chip, or in his own words. */
export interface Like {
  id: string;
  kind: 'like' | 'dislike';
  /** The words that go into the copy: the chip label, or what Joe said. */
  text: string;
  /** The photo of the question (an id of a photo of the post), or null. */
  photoId: string | null;
  via: 'tap' | 'said';
}

/** The interview of a draft, kept in `posts.interview` (jsonb). */
export interface Interview {
  likes: Like[];
  /** How many questions the Interviewer asked; at most 3. */
  asked: number;
}

/** The props of the `PhotoQuestion` component of the WCT Marquetry catalog (the `ask` tool). */
export interface PhotoQuestionProps {
  /** An id of a photo of the post, never a URL. */
  photoId: string;
  question: string;
  /** Why Claude asks: which photo, and what the talk did not say. */
  why: string;
  /** The chips; Joe can pick more than one. */
  options: string[];
  kind: 'like' | 'dislike';
}

/** Where a line of the polished copy came from (the marks on the Suggest screen). */
export interface CopySource {
  source: 'talk' | 'ask';
  /** For `ask`: the like that gave the line. */
  likeId?: string;
  photoId?: string | null;
}
