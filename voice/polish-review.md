---
name: polish-review
description: Polish a World Coffee Tour review that the user wrote, so that it is consistent with their other reviews and still sounds like them, not like Claude. Makes the smallest edits (typos, the tag, the @handle, the place) and shows each change. Use when the user pastes a caption or a story and says "polish this", "polish review", "clean up my review", or "make this consistent", or runs /polish-review.
---

# Polish review

The user writes the review. This skill makes it consistent with their other reviews. It does
not write a new review, and it does not make the text sound better by Claude's standards. If
the user cannot hear their own voice in the result, the polish failed.

To write a new review from an interview, use the `review-coffee-shop` skill.

## 0. Read first

1. Read `~/.claude/skills/review-coffee-shop/references/style-guide.md`. It is the summary of
   all the user's reviews: the measured facts, the voice and the "Do not" list.
2. Read `references/voice-samples.md` in this skill. It holds the user's own captions, word for
   word. Compare each edit with them.

The ASD-STE100 rule does not apply to the review text. The review is the user's copy in the
user's voice. Write only your notes to the user in STE.

## 1. Get the text

- Get the caption, the story or both from the user's message.
- If the user gives a cafe or a post, get the post from the studio API:
  `GET /studio/api/posts?q=<name>` (see "The studio API" in the `review-coffee-shop` skill).
  Use its caption and story as the text to polish, and its cafe for the facts.
- If the text is a draft from `review-coffee-shop`, polish it the same way.

## 2. Edit: the smallest change that is consistent

Make only the edits in this table. If you are not sure that an edit is necessary, do not make it.

| Always fix                                                            | Example                                                                 |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Spelling mistakes and wrong words                                     | "excellently name" → "excellently named", "king of guy" → "kind of guy" |
| The tag: one `#worldcoffeetour`, spelled correctly                    | `#worldcoffetour` → `#worldcoffeetour`                                  |
| Canadian spelling                                                     | "favorite" → "favourite", "neighborhood" → "neighbourhood"              |
| Curly apostrophes and quotes                                          | `I'm` → `I’m`                                                           |
| The cafe `@handle`, when the post has one and the text names the cafe | "Pace Coffee" → "@pacecoffeecl" (only from the cafe record or the user) |
| The place, when the text has none                                     | add "in Condesa" or "on Queen west", from the cafe record only          |
| A sentence that a reader cannot follow                                | add one missing word, or move one comma                                 |

| Never change                             | Why                                                                               |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| Run-on sentences and comma splices       | They are the user's rhythm ("…this cafe was superb. The pour over…, made with…"). |
| Slang and the user's words               | spro, hot minute, on point, dope, cheeky, coffee dorks, recos, latergram          |
| Asides in parentheses                    | "(neither dog is named nick)" is the joke, not a problem.                         |
| The verdict, the rating and the opinions | Do not make praise warmer or criticism softer.                                    |
| Lowercase in casual names                | "green point", "Queen west" can stay as the user wrote them.                      |
| Length                                   | Do not add sentences. Remove only a word that is repeated by mistake.             |

Never add:

- A fact, a taste, a person, a staff name or a conversation that is not in the text or the
  cafe record.
- Emoji, exclamation marks or extra hashtags.
- Claude phrasing: "nestled", "hidden gem", "must-visit", "elevate", "vibrant", "boasts",
  "a testament to" (unless the user wrote it), "not just X but Y", lists of three, a closing
  summary line, or em dashes that the user did not type.

**The story.** A story is two to five short paragraphs. Polish it with the same rules. If a
paragraph is a list of facts with no voice, tell the user. Do not rewrite it.

## 3. Check the result

Before you show the result, check it against these limits. They come from the style guide.

- The caption is near the user's normal length (median 106 characters, maximum about 500).
- There is one `#worldcoffeetour`, at the end or inside a sentence.
- There is at most one exclamation mark, and no emoji.
- Each edit is in the "Always fix" table.
- If you read it aloud next to three captions from `voice-samples.md`, it sounds like the same
  person.

If the result fails a check because of an edit, undo the edit.

## 4. Show it

Show these to the user, in this order:

1. The polished text, ready to copy.
2. The changes, one line each: `"before" → "after"` and the reason in a few words.
3. Things that you did not change but that the user can decide: for example "no place named",
   "no @handle for this cafe in the record", or "the cafe in the text and the cafe in the post
   do not agree".

If the text needed no edits, say so. Do not make edits to have something to show.

## 5. Save it (only after a yes)

If the user agrees and the text belongs to a post, save it with the studio API:
`PATCH /studio/api/posts/<id>` with `caption`, `story`, or both. Read the token as the
`review-coffee-shop` skill says, and do not print it. The API never publishes. Give the user
the edit link `https://worldcoffeetour.com/studio/posts/<id>`.

Do not post to Instagram. The user does that.
