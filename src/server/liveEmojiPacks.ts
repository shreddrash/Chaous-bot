import type { LiveEmojiItem } from '../shared/types.ts';

export type LivePackCategory =
  | 'all'
  | 'gif'
  | 'pepe'
  | 'cat'
  | 'meme'
  | 'crazy'
  | 'anime'
  | 'gaming';

interface SevenTvFile {
  name: string;
  format: string;
  width: number;
  size: number;
}

interface SevenTvItem {
  id: string;
  name: string;
  animated: boolean;
  host?: {
    url?: string;
    files?: SevenTvFile[];
  };
}

interface FfzEmoticon {
  id: number;
  name: string;
  urls?: Record<string, string>;
}

const DISCORD_MAX_EMOJI_BYTES = 250 * 1024;
const CACHE_TTL_MS = 10 * 60 * 1000;

const packCache = new Map<
  string,
  { expiresAt: number; items: LiveEmojiItem[] }
>();

export function sanitizeDiscordEmojiName(
  raw: string,
  fallbackPrefix = 'emote'
): string {
  let clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (clean.length < 2) {
    clean = `${fallbackPrefix}_${clean || 'pack'}`.slice(0, 32);
  }
  return clean;
}

function normalizeHostUrl(rawUrl: string): string {
  if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
  if (rawUrl.startsWith('http://')) return rawUrl.replace('http://', 'https://');
  return rawUrl;
}

function pickBest7tvFile(
  item: SevenTvItem,
  requireGif = false
): { fileName: string; size: number; animated: boolean } | null {
  const files = item.host?.files ?? [];
  const wantedFormat = item.animated ? 'GIF' : 'PNG';
  const candidates = files
    .filter(
      (f) =>
        f.format.toUpperCase() === wantedFormat &&
        f.size > 0 &&
        f.size <= DISCORD_MAX_EMOJI_BYTES
    )
    .sort((a, b) => b.width - a.width);

  if (candidates.length > 0) {
    const chosen = candidates[0];
    return {
      fileName: chosen.name,
      size: chosen.size,
      animated: item.animated,
    };
  }

  if (item.animated && !requireGif) {
    const pngFallback = files
      .filter(
        (f) =>
          f.format.toUpperCase() === 'PNG' &&
          f.size > 0 &&
          f.size <= DISCORD_MAX_EMOJI_BYTES
      )
      .sort((a, b) => b.width - a.width);
    if (pngFallback.length > 0) {
      return {
        fileName: pngFallback[0].name,
        size: pngFallback[0].size,
        animated: false,
      };
    }
  }

  return null;
}

async function query7tvEmotes(
  searchQuery: string,
  packLabel: string,
  limit = 50,
  animatedOnly?: boolean
): Promise<LiveEmojiItem[]> {
  const hasAnimFilter = typeof animatedOnly === 'boolean';
  const gql = hasAnimFilter
    ? `query($q: String!, $limit: Int!, $anim: Boolean!) {
        emotes(query: $q, limit: $limit, page: 1, filter: { animated: $anim }, sort: { value: "popularity", order: DESCENDING }) {
          items {
            id
            name
            animated
            host {
              url
              files { name format width size }
            }
          }
        }
      }`
    : `query($q: String!, $limit: Int!) {
        emotes(query: $q, limit: $limit, page: 1, sort: { value: "popularity", order: DESCENDING }) {
          items {
            id
            name
            animated
            host {
              url
              files { name format width size }
            }
          }
        }
      }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const variables: Record<string, unknown> = { q: searchQuery, limit };
    if (hasAnimFilter) {
      variables.anim = animatedOnly;
    }

    const res = await fetch('https://7tv.io/v3/gql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: gql, variables }),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: { emotes?: { items?: SevenTvItem[] } };
    };
    const items = data?.data?.emotes?.items ?? [];
    const mapped: LiveEmojiItem[] = [];
    for (const item of items) {
      if (!item.host?.url) continue;
      const picked = pickBest7tvFile(item, animatedOnly === true);
      if (!picked) continue;
      const baseHost = normalizeHostUrl(item.host.url).replace(/\/+$/, '');
      if (!baseHost.startsWith('https://cdn.7tv.app/')) continue;
      const safeName = sanitizeDiscordEmojiName(item.name);
      mapped.push({
        id: `7tv_${item.id}`,
        name: safeName,
        label: item.name,
        pack: packLabel,
        animated: picked.animated,
        imageUrl: `${baseHost}/${picked.fileName}`,
        source: '7tv',
        sizeBytes: picked.size,
      });
    }
    return mapped;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFfzPopular(limit = 60, page = 1): Promise<LiveEmojiItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(
      `https://api.frankerfacez.com/v1/emoticons?sort=count-desc&per_page=${Math.min(
        100,
        Math.max(10, limit)
      )}&page=${page}`,
      { signal: controller.signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { emoticons?: FfzEmoticon[] };
    const list = data?.emoticons ?? [];
    const mapped: LiveEmojiItem[] = [];
    for (const emo of list) {
      const rawUrl = emo.urls?.['4'] ?? emo.urls?.['2'] ?? emo.urls?.['1'];
      if (!rawUrl) continue;
      const url = normalizeHostUrl(rawUrl);
      if (!url.startsWith('https://cdn.frankerfacez.com/')) continue;
      const safeName = sanitizeDiscordEmojiName(emo.name);
      mapped.push({
        id: `ffz_${emo.id}`,
        name: safeName,
        label: emo.name,
        pack: 'meme',
        animated: false,
        imageUrl: url,
        source: 'ffz',
        sizeBytes: 32000,
      });
    }
    return mapped;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function dedupeByName(items: LiveEmojiItem[]): LiveEmojiItem[] {
  const seen = new Set<string>();
  const out: LiveEmojiItem[] = [];
  for (const item of items) {
    const key = item.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function interleaveAnimatedAndStatic(items: LiveEmojiItem[]): LiveEmojiItem[] {
  const gifs = items.filter((i) => i.animated);
  const pngs = items.filter((i) => !i.animated);
  const mixed: LiveEmojiItem[] = [];
  const maxLen = Math.max(gifs.length, pngs.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < gifs.length) mixed.push(gifs[i]);
    if (i < pngs.length) mixed.push(pngs[i]);
  }
  return mixed;
}

const PACK_QUERIES: Record<
  Exclude<LivePackCategory, 'all' | 'gif' | 'meme'>,
  string[]
> = {
  pepe: ['pepe', 'peepo', 'monka'],
  cat: ['cat', 'kitty', 'meow'],
  crazy: ['skull', 'explode', 'troll', 'sus', 'chaos', 'rage', 'dance'],
  anime: ['anime', 'ayaya', 'waifu'],
  gaming: ['gta', 'gamer', 'gg', 'clutch'],
};

export async function fetchLiveEmojiPack(
  pack: LivePackCategory = 'all',
  customSearch = ''
): Promise<LiveEmojiItem[]> {
  const trimmedSearch = customSearch.trim().toLowerCase();
  const cacheKey = trimmedSearch
    ? `search:${trimmedSearch}`
    : `pack:${pack}`;

  const cached = packCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  let items: LiveEmojiItem[] = [];

  if (trimmedSearch) {
    const [anim, stat] = await Promise.all([
      query7tvEmotes(trimmedSearch, 'search', 45, true),
      query7tvEmotes(trimmedSearch, 'search', 45, false),
    ]);
    items = interleaveAnimatedAndStatic([...anim, ...stat]);
  } else if (pack === 'gif') {
    const [topGif, danceGif, pepeGif, catGif, crazyGif, animeGif] =
      await Promise.all([
        query7tvEmotes('', 'gif', 80, true),
        query7tvEmotes('dance', 'gif', 35, true),
        query7tvEmotes('pepe', 'gif', 35, true),
        query7tvEmotes('cat', 'gif', 35, true),
        query7tvEmotes('explode', 'gif', 30, true),
        query7tvEmotes('troll', 'gif', 30, true),
      ]);
    items = [...topGif, ...danceGif, ...pepeGif, ...catGif, ...crazyGif, ...animeGif];
  } else if (pack === 'all') {
    const [
      topGif,
      danceGif,
      explodeGif,
      trollGif,
      pepeGif,
      catGif,
      topStatic,
      crazyStatic,
      pepeStatic,
      ffz1,
    ] = await Promise.all([
      query7tvEmotes('', 'trending', 80, true),
      query7tvEmotes('dance', 'crazy', 30, true),
      query7tvEmotes('explode', 'crazy', 25, true),
      query7tvEmotes('troll', 'crazy', 25, true),
      query7tvEmotes('pepe', 'pepe', 35, true),
      query7tvEmotes('cat', 'cat', 30, true),
      query7tvEmotes('', 'trending', 70, false),
      query7tvEmotes('skull', 'crazy', 30, false),
      query7tvEmotes('pepe', 'pepe', 30, false),
      fetchFfzPopular(60, 1),
    ]);
    items = interleaveAnimatedAndStatic([
      ...topGif,
      ...danceGif,
      ...explodeGif,
      ...trollGif,
      ...pepeGif,
      ...catGif,
      ...topStatic,
      ...crazyStatic,
      ...pepeStatic,
      ...ffz1,
    ]);
  } else if (pack === 'meme') {
    const [ffz, m1, m2, m3] = await Promise.all([
      fetchFfzPopular(60, 1),
      query7tvEmotes('kekw', 'meme', 35),
      query7tvEmotes('meme', 'meme', 35),
      query7tvEmotes('bruh', 'meme', 30),
    ]);
    items = interleaveAnimatedAndStatic([...m1, ...m2, ...m3, ...ffz]);
  } else {
    const queries = PACK_QUERIES[pack];
    const batches = await Promise.all(
      queries.map((q) => query7tvEmotes(q, pack, 35))
    );
    items = interleaveAnimatedAndStatic(batches.flat());
  }

  const deduped = dedupeByName(items);
  packCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    items: deduped,
  });
  return deduped;
}

export async function downloadAllowedEmojiBuffer(
  imageUrl: string
): Promise<Buffer> {
  const parsed = new URL(imageUrl);
  if (
    parsed.protocol !== 'https:' ||
    (parsed.hostname !== 'cdn.7tv.app' &&
      parsed.hostname !== 'cdn.frankerfacez.com')
  ) {
    throw new Error('Blocked unsupported emoji asset host.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(parsed.toString(), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading emoji asset.`);
    }
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length === 0 || buf.length > 256 * 1024) {
      throw new Error(
        `Emoji image size (${Math.round(buf.length / 1024)} KB) exceeds Discord's 256 KB limit.`
      );
    }
    return buf;
  } finally {
    clearTimeout(timer);
  }
}
