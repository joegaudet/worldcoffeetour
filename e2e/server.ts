// The site of the Playwright tests (site.ts), with forty posts in the studio and six stops on the
// reader pages. The Interviewer of two drafts (`ASKED`, `TOLD`) has a script
// (interview.ts). `pnpm test:e2e` bundles this
// file with Vite, as the reader pages and the Markdown of the server need it.
import type { Narrator } from '../server/narrate';
import { memoryPosts, type PostRow } from '../server/posts-store';
import { ASKED, COMPLETE, TOLD } from './constants';
import { scriptedInterviewer } from './interview';
import { serveSite } from './site';
import { COMMENTS, STOPS, SUGGESTIONS } from './tour-seed';

const PORT = Number(process.env['E2E_PORT'] ?? 8798);

const CITIES = ['Toronto', 'Mexico City', 'Lisbon', 'Tokyo'];
/** Forty posts: each third one is a draft that still needs something. The cafes come from them. */
const rows: PostRow[] = Array.from({ length: 40 }, (_, i) => {
  const draft = i % 3 === 0;
  return {
    id: `p${i + 1}`,
    slug: `cafe-${i + 1}`,
    title: `Cafe ${i + 1}`,
    caption: `The caption of cafe ${i + 1}.`,
    status: draft ? 'draft' : 'published',
    rating: draft ? null : String((i % 5) + 1),
    visited: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
    // One long name: a row must cut it, and not make the page wider.
    cafe:
      i === 2
        ? 'Amazing stop on the Whistler road, with a rocket of a cortado'
        : `Cafe ${i + 1}`,
    city: CITIES[i % CITIES.length]!,
    country: 'Canada',
    // These posts have one photo: a capture of them can open the Talk step.
    photos: ['p1', ASKED, TOLD, COMPLETE].includes(`p${i + 1}`) ? 1 : 0,
    cover: null,
    hasStory: false,
    pinned: true,
  };
});

const posts = memoryPosts(rows);
// A voice take: the copy needs the words of Joe, and so does the Post step.
for (const id of [TOLD, COMPLETE]) {
  const take = await posts.addNarration(id, {
    url: 'https://blob.example/take.m4a',
    media_type: 'audio/mp4',
    duration_seconds: 24,
  });
  await posts.setTranscript(
    id,
    take!.narrations[0]!.id,
    'I had the pour over and it was sweet.',
    'transcribed',
  );
}
await posts.update(COMPLETE, { rating: '4' });

const narrator: Narrator = {
  transcribe: () => Promise.resolve('I had the pour over and it was sweet.'),
  polish: ({ likes = [], direction }) =>
    Promise.resolve({
      caption: direction
        ? 'Sweet pour over.'
        : 'I had the pour over and it was sweet.',
      story: likes.map((like) => like.text).join(' '),
      edits: [],
      tone: { sounds_like_joe: true, notes: [] },
    }),
};

const interviewer = scriptedInterviewer({
  posts,
  narrator,
  // The turn of Claude goes on after its question shows, as with a model.
  delay: 250,
  questions: [
    // Two long questions: the Ask view must scroll on the closed Duo.
    {
      question: 'Is this stop a cafe?',
      why: 'The photo shows closet doors and a bed, not a cafe. The narration says "not really a cafe" and talks only about button spacing. The record has no name, place or drink, so the reader cannot tell where this stop is.',
      options: [
        'A cafe, I just have not got to the coffee yet',
        'This is a test capture, not a real stop',
        'My own room, not a cafe',
        'Somewhere else, I will say it in my own words',
        'A hotel room, and the coffee comes from the lobby',
        'I do not know yet, ask me again after the coffee',
      ],
    },
    {
      question: 'Who made the coffee?',
      why: 'The photo shows a cup on a small table beside a lamp and a book, and the talk names nobody. A reader wants to know if a barista made it, or if it came from a machine in the lobby, as the two are not the same stop.',
      options: [
        'The barista',
        'I made it with the kettle in the room',
        'The machine in the lobby',
        'A friend who lives here made it for me',
        'I will say it in my own words',
      ],
    },
    {
      question: 'Would you go back?',
      why: 'The talk does not say it.',
      options: ['Yes', 'No'],
    },
  ],
});

await serveSite({
  port: PORT,
  stops: STOPS,
  posts,
  comments: COMMENTS,
  suggestions: SUGGESTIONS,
  narrator,
  // The other drafts have no Interviewer, as on a host with no model.
  interviewer: {
    ...interviewer,
    open: (post, user) =>
      post === ASKED || post === TOLD
        ? interviewer.open(post, user)
        : Promise.reject(new Error('This draft has no Interviewer.')),
  },
});
