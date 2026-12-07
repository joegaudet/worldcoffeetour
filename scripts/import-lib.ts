// Pure functions of the one-time import: read the saved old site (data/site) and the Instagram
// export (data/ig-worldcoffeetour.json), and join them into stops.
// shortcut: regexes, not an HTML parser; the old site's markup is generated and frozen, upgrade if it ever is not.

export type Rating = '1' | '2' | '3' | '4' | '5' | '5+';

export interface SitePost {
  slug: string;
  title: string;
  rating: Rating | null;
  city: string;
  country: string;
  visitedOn: string;
  lat: number | null;
  lng: number | null;
  caption: string;
  images: string[];
}

export interface IgPost {
  id: string;
  caption?: string;
  timestamp: string;
  permalink?: string;
  media_type?: string;
  media_url?: string;
  children?: { data: { id: string; media_url?: string }[] };
}

export interface Place {
  continent: string;
  country: string;
  city: string;
}

export interface Stop {
  slug: string;
  title: string;
  rating: Rating | null;
  status: 'draft' | 'published';
  visitedOn: string;
  caption: string;
  cafe: {
    name: string;
    city: string | null;
    country: string | null;
    continent: string | null;
    lat: number | null;
    lng: number | null;
  };
  igMediaId: string | null;
  igPermalink: string | null;
  igCaption: string | null;
  photos: string[];
}

const OLD_SITE = 'https://worldcoffeetour.joegaudet.com';
const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const unescape = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const text = (html: string) =>
  unescape(
    html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
const pick = (html: string, re: RegExp) => re.exec(html)?.[1] ?? null;

export function parseRating(s: string): Rating | null {
  const cups = (s.match(/☕/g) ?? []).length;
  if (cups === 0) return null;
  return (
    cups >= 5 && /☕\s*\+/.test(s) ? '5+' : String(Math.min(cups, 5))
  ) as Rating;
}

function isoDate(s: string): string {
  const m = /([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/.exec(s);
  if (!m) throw new Error(`unknown date: ${s}`);
  const month = MONTHS.indexOf(m[1]!.toLowerCase()) + 1;
  if (month === 0) throw new Error(`unknown month: ${s}`);
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
}

export function parseSitePost(html: string, path: string): SitePost {
  const slug = decodeURIComponent(
    path.replace(/^\/coffee\//, '').replace(/\/$/, ''),
  );
  const heading = text(
    pick(html, /<h1 class="post-title[^"]*">([\s\S]*?)<\/h1>/) ?? '',
  );
  const location = text(
    pick(html, /<span class="location">([\s\S]*?)<\/span>/) ?? '',
  ).replace(/^📍\s*/, '');
  const [city = '', country = ''] = location.split(/,\s*(?=[^,]+$)/);
  const lat = pick(html, /data-lat="([-\d.]+)"/);
  const lng = pick(html, /data-lng="([-\d.]+)"/);
  const content =
    pick(html, /<div class="post-content">([\s\S]*?)<\/article>/) ?? '';
  return {
    slug,
    title: heading.replace(/\s*-\s*[☕\s+]+$/, '').trim(),
    rating: parseRating(heading),
    city,
    country,
    visitedOn: isoDate(
      text(pick(html, /<span class="date">([\s\S]*?)<\/span>/) ?? ''),
    ),
    lat: lat ? Number(lat) : null,
    lng: lng ? Number(lng) : null,
    caption: text(
      pick(html, /<div class="post-description">([\s\S]*?)<\/div>/) ?? '',
    ),
    images: [...content.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]!),
  };
}

export function parseHomeCards(html: string): Map<string, Place> {
  const cards = new Map<string, Place>();
  const cities = html.split('<div class="city-section"').slice(1);
  for (const section of cities) {
    const place = {
      continent: unescape(pick(section, /data-continent="([^"]+)"/) ?? ''),
      country: unescape(pick(section, /data-country="([^"]+)"/) ?? ''),
      city: unescape(pick(section, /data-city="([^"]+)"/) ?? ''),
    };
    for (const m of section.matchAll(
      /href="\/coffee\/([^"]+)\/" class="coffee-card"/g,
    ))
      cards.set(decodeURIComponent(m[1]!), place);
  }
  return cards;
}

/** The old photo files end with the Instagram media ID: `…_n_17863362717037374.jpg`. */
export function mediaIdOf(src: string): string | null {
  return /_(\d{15,20})\.\w+$/.exec(src)?.[1] ?? null;
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/#\w+/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
}

function titleFromCaption(caption: string): string {
  const first = caption
    .replace(/#\w+/g, '')
    .split(/[.!?\n]/)[0]!
    .trim();
  return (first || 'Untitled stop').slice(0, 60).trim();
}

export function buildStops({
  ig,
  sitePosts,
  cards,
}: {
  ig: IgPost[];
  sitePosts: SitePost[];
  cards: Map<string, Place>;
}): Stop[] {
  const byMediaId = new Map<string, IgPost>();
  for (const post of ig) {
    byMediaId.set(post.id, post);
    for (const child of post.children?.data ?? [])
      byMediaId.set(child.id, post);
  }

  const used = new Set<string>();
  const stops: Stop[] = sitePosts.map((post) => {
    const match = post.images
      .map(mediaIdOf)
      .find((id) => id && byMediaId.has(id));
    const igPost = match ? byMediaId.get(match)! : null;
    if (igPost) used.add(igPost.id);
    const place = cards.get(post.slug);
    return {
      slug: post.slug,
      title: post.title,
      rating: post.rating,
      status: 'published',
      visitedOn: post.visitedOn,
      caption: post.caption,
      cafe: {
        name: post.title,
        city: place?.city ?? post.city ?? null,
        country: place?.country ?? post.country ?? null,
        continent: place?.continent ?? null,
        lat: post.lat,
        lng: post.lng,
      },
      igMediaId: igPost?.id ?? null,
      igPermalink: igPost?.permalink ?? null,
      igCaption: igPost?.caption ?? null,
      photos: post.images.map((src) =>
        src.startsWith('http') ? src : OLD_SITE + src,
      ),
    };
  });

  const slugs = new Set(stops.map((s) => s.slug));
  for (const post of ig) {
    if (used.has(post.id)) continue;
    const caption = post.caption ?? '';
    const title = titleFromCaption(caption);
    const date = post.timestamp.slice(0, 10);
    let slug = `${date}-${slugify(title) || 'stop'}`;
    for (let n = 2; slugs.has(slug); n++)
      slug = `${date}-${slugify(title) || 'stop'}-${n}`;
    slugs.add(slug);
    const media = post.children?.data.length ? post.children.data : [post];
    stops.push({
      slug,
      title,
      rating: null,
      status: 'draft',
      visitedOn: date,
      caption,
      cafe: {
        name: title,
        city: null,
        country: null,
        continent: null,
        lat: null,
        lng: null,
      },
      igMediaId: post.id,
      igPermalink: post.permalink ?? null,
      igCaption: caption,
      photos: media
        .map((m) => m.media_url)
        .filter((u): u is string => Boolean(u)),
    });
  }
  return stops;
}
