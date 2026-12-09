import { describe, expect, it } from 'vitest';
import { eligible, igStep, NO_IG, type IgCall } from './ig-publish';

const jpg = (n: number) => ({
  url: `https://b/p/${n}.jpg`,
  media_type: 'image/jpeg',
});
const mp4 = { url: 'https://b/p/clip.mp4', media_type: 'video/mp4' };
const webm = { url: 'https://b/p/clip.webm', media_type: 'video/webm' };
const png = { url: 'https://b/p/x.png', media_type: 'image/png' };

/** A fake Composio: each call is logged; containers finish when `ready` says so. */
function fake(ready: (id: string) => string = () => 'FINISHED') {
  const log: { tool: string; args: Record<string, unknown> }[] = [];
  let n = 0;
  const call: IgCall = (tool, args) => {
    log.push({ tool, args });
    if (tool === 'INSTAGRAM_GET_POST_STATUS')
      return Promise.resolve({
        status_code: ready(String(args['creation_id'])),
      });
    if (tool === 'INSTAGRAM_GET_IG_MEDIA')
      return Promise.resolve({
        id: args['ig_media_id'],
        permalink: 'https://www.instagram.com/p/abc/',
        timestamp: '2026-12-08T10:00:00+0000',
      });
    return Promise.resolve({ id: `c${++n}` });
  };
  return { call, log, tools: () => log.map((l) => l.tool) };
}

const start = { children: [], container: null, media: null, permalink: null };
const deps = (call: IgCall) => ({ call, igUserId: 'ig-1' });

async function run(
  post: { caption: string; media: { url: string; media_type: string }[] },
  call: IgCall,
) {
  let ig = { ...start } as Parameters<typeof igStep>[1];
  for (let i = 0; i < 10 && !ig.media; i++)
    ig = (await igStep(post, ig, deps(call))).ig;
  return ig;
}

describe('eligible', () => {
  it('takes JPEG photos and MP4 clips, at most 10', () => {
    const items = [
      png,
      webm,
      ...Array.from({ length: 11 }, (_, i) => jpg(i)),
      mp4,
    ];
    const ok = eligible(items);
    expect(ok).toHaveLength(10);
    expect(ok.every((m) => m.media_type === 'image/jpeg')).toBe(true);
  });
});

describe('igStep', () => {
  it('posts a carousel: one child for each item, in order, then the parent, then publishes', async () => {
    const f = fake();
    const ig = await run(
      { caption: 'Good #worldcoffeetour', media: [jpg(1), mp4, jpg(2)] },
      f.call,
    );
    const children = f.log.filter(
      (l) => l.tool === 'INSTAGRAM_POST_IG_USER_MEDIA',
    );
    expect(
      children.map((c) => c.args['image_url'] ?? c.args['video_url']),
    ).toEqual([jpg(1).url, mp4.url, jpg(2).url]);
    expect(children.every((c) => c.args['is_carousel_item'] === true)).toBe(
      true,
    );
    expect(children[1]!.args['media_type']).toBe('VIDEO');
    const parent = f.log.find(
      (l) => l.tool === 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER',
    )!;
    expect(parent.args['children']).toEqual(['c1', 'c2', 'c3']);
    expect(parent.args['caption']).toBe('Good #worldcoffeetour');
    expect(
      f.tools().filter((t) => t === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH'),
    ).toHaveLength(1);
    expect(ig.permalink).toBe('https://www.instagram.com/p/abc/');
  });

  it('posts one photo as a single post, with the hashtag encoded as the tool asks', async () => {
    const f = fake();
    await run({ caption: 'Good #worldcoffeetour', media: [jpg(1)] }, f.call);
    const single = f.log.find(
      (l) => l.tool === 'INSTAGRAM_POST_IG_USER_MEDIA',
    )!;
    expect(single.args['image_url']).toBe(jpg(1).url);
    expect(single.args['caption']).toBe('Good %23worldcoffeetour');
    expect(f.tools()).not.toContain('INSTAGRAM_CREATE_CAROUSEL_CONTAINER');
  });

  it('posts one clip as a Reel', async () => {
    const f = fake();
    await run({ caption: 'Good #worldcoffeetour', media: [mp4] }, f.call);
    const reel = f.log.find((l) => l.tool === 'INSTAGRAM_POST_IG_USER_MEDIA')!;
    expect(reel.args['media_type']).toBe('REELS');
    expect(reel.args['video_url']).toBe(mp4.url);
  });

  it('waits while a clip is processing, and does not make the parent yet', async () => {
    const f = fake(() => 'IN_PROGRESS');
    let ig = (
      await igStep(
        { caption: 'x', media: [jpg(1), mp4] },
        { ...start },
        deps(f.call),
      )
    ).ig;
    const step = await igStep(
      { caption: 'x', media: [jpg(1), mp4] },
      ig,
      deps(f.call),
    );
    ig = step.ig;
    expect(step.waiting).toBe(true);
    expect(ig.container).toBeNull();
    expect(f.tools()).not.toContain('INSTAGRAM_CREATE_CAROUSEL_CONTAINER');
  });

  it('does nothing when the post is already on Instagram', async () => {
    const f = fake();
    const step = await igStep(
      { caption: 'x', media: [jpg(1)] },
      { children: [], container: 'c9', media: 'm1', permalink: 'p' },
      deps(f.call),
    );
    expect(f.log).toEqual([]);
    expect(step.ig.media).toBe('m1');
  });

  it('reuses the container on a retry, so a second call cannot post twice', async () => {
    const f = fake();
    const step = await igStep(
      { caption: 'x', media: [jpg(1), jpg(2)] },
      { children: ['c1', 'c2'], container: 'c3', media: null, permalink: null },
      deps(f.call),
    );
    expect(f.tools()).not.toContain('INSTAGRAM_POST_IG_USER_MEDIA');
    expect(f.tools()).not.toContain('INSTAGRAM_CREATE_CAROUSEL_CONTAINER');
    expect(
      f.log.find((l) => l.tool === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH')!
        .args['creation_id'],
    ).toBe('c3');
    expect(step.ig.media).toBeTruthy();
  });

  it('forgets a container in ERROR, so the next call makes a new one', async () => {
    const f = fake((id) => (id === 'c3' ? 'ERROR' : 'FINISHED'));
    await expect(
      igStep(
        { caption: 'x', media: [jpg(1), jpg(2)] },
        {
          children: ['c1', 'c2'],
          container: 'c3',
          media: null,
          permalink: null,
        },
        deps(f.call),
      ),
    ).rejects.toMatchObject({ ig: { children: [], container: null } });
  });

  it('refuses a post with nothing that Instagram takes', async () => {
    const f = fake();
    await expect(
      igStep({ caption: 'x', media: [webm, png] }, { ...start }, deps(f.call)),
    ).rejects.toThrow(NO_IG);
  });
});
