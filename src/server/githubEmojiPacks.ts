import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { Resvg } from '@resvg/resvg-js';
import type {
  GithubPackEmojiItem,
  GithubPackSummary,
} from '../shared/types.ts';

const GITHUB_UPLOADS_API =
  'https://api.github.com/repos/shredrash1-wq/downlaodinges/contents/uploads';

const PACKS_DIR = path.resolve(process.cwd(), 'data/github_packs');
const DISCORD_MAX_BYTES = 256 * 1024;
const ALLOWED_EXTS = new Set(['.png', '.gif', '.jpg', '.jpeg', '.webp']);

interface CachedEmojiAsset {
  id: string;
  name: string;
  label: string;
  packId: string;
  packLabel: string;
  animated: boolean;
  ext: string;
  contentType: string;
  sizeBytes: number;
  buffer: Buffer;
}

interface PackCache {
  summaries: GithubPackSummary[];
  assets: CachedEmojiAsset[];
  byKey: Map<string, CachedEmojiAsset>;
}

let cachedPacks: PackCache | null = null;
let loadingPromise: Promise<PackCache> | null = null;

function toPackId(zipFileName: string): string {
  return zipFileName
    .replace(/\.zip$/i, '')
    .replace(/-emojigg-pack$/i, '')
    .replace(/^\d+-/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
}

function toPackLabel(packId: string): string {
  return packId
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function sanitizeEmojiName(rawFileBase: string): string {
  // Strip emoji.gg numeric prefixes like "948858-" or "2017_"
  const stripped = rawFileBase.replace(/^\d+[-_]+/, '') || rawFileBase;
  let clean = stripped
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (clean.length < 2) {
    clean = `emozy_${clean || 'pack'}`.slice(0, 32);
  }
  return clean;
}

function mimeForExt(ext: string): string {
  if (ext === '.gif') return 'image/gif';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

async function ensureZipFilesOnDisk(): Promise<string[]> {
  fs.mkdirSync(PACKS_DIR, { recursive: true });
  let existing = fs
    .readdirSync(PACKS_DIR)
    .filter((f) => f.toLowerCase().endsWith('.zip'))
    .sort();

  if (existing.length > 0) {
    return existing;
  }

  // Auto-fetch from the user's GitHub repo if local cache is missing
  try {
    const res = await fetch(GITHUB_UPLOADS_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'chaos-family-bot',
      },
    });
    if (res.ok) {
      const files = (await res.json()) as Array<{
        name: string;
        download_url?: string;
      }>;
      if (Array.isArray(files)) {
        for (const item of files) {
          if (!item.name.toLowerCase().endsWith('.zip') || !item.download_url) {
            continue;
          }
          const zipRes = await fetch(item.download_url);
          if (!zipRes.ok) continue;
          const buf = Buffer.from(await zipRes.arrayBuffer());
          const safeFileName = path.basename(item.name);
          fs.writeFileSync(path.join(PACKS_DIR, safeFileName), buf);
        }
      }
    }
  } catch (err) {
    console.error('[CHAOS FAMILY] Failed downloading GitHub emoji ZIPs:', err);
  }

  existing = fs
    .readdirSync(PACKS_DIR)
    .filter((f) => f.toLowerCase().endsWith('.zip'))
    .sort();
  return existing;
}

async function shrinkStaticIfNeeded(
  buf: Buffer,
  ext: string
): Promise<{ buffer: Buffer; ext: string } | null> {
  if (buf.length <= DISCORD_MAX_BYTES) {
    return { buffer: buf, ext };
  }
  if (ext === '.gif') {
    // Animated GIFs cannot be shrunk to static PNG without losing animation,
    // and Discord rejects >256KB GIFs.
    return null;
  }
  try {
    const mime = mimeForExt(ext);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><image href="data:${mime};base64,${buf.toString('base64')}" x="0" y="0" width="128" height="128" preserveAspectRatio="xMidYMid meet"/></svg>`;
    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 128 } });
    const pngBuf = Buffer.from(resvg.render().asPng());
    if (pngBuf.length <= DISCORD_MAX_BYTES) {
      return { buffer: pngBuf, ext: '.png' };
    }
    return null;
  } catch {
    return null;
  }
}

async function buildPackCache(): Promise<PackCache> {
  const zipNames = await ensureZipFilesOnDisk();
  const summaries: GithubPackSummary[] = [];
  const assets: CachedEmojiAsset[] = [];
  const byKey = new Map<string, CachedEmojiAsset>();
  const usedNames = new Set<string>();

  for (const zipFileName of zipNames) {
    const fullPath = path.join(PACKS_DIR, zipFileName);
    const packId = toPackId(zipFileName);
    const packLabel = toPackLabel(packId);

    let staticCount = 0;
    let animatedCount = 0;

    try {
      const zipData = fs.readFileSync(fullPath);
      const zip = await JSZip.loadAsync(zipData);

      for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
        if (zipEntry.dir) continue;
        if (
          entryPath.includes('..') ||
          entryPath.startsWith('/') ||
          entryPath.includes('\\') ||
          entryPath.includes('__MACOSX')
        ) {
          continue;
        }
        const base = path.posix.basename(entryPath);
        if (base.startsWith('.')) continue;
        const ext = path.posix.extname(base).toLowerCase();
        if (!ALLOWED_EXTS.has(ext)) continue;

        const rawStem = path.posix.basename(base, ext);
        const baseClean = sanitizeEmojiName(rawStem);

        let uniqueName = baseClean;
        let suffix = 2;
        while (usedNames.has(uniqueName)) {
          const tag = `_${suffix++}`;
          uniqueName = `${baseClean.slice(0, 32 - tag.length)}${tag}`;
        }

        const rawBuffer = await zipEntry.async('nodebuffer');
        const prepared = await shrinkStaticIfNeeded(rawBuffer, ext);
        if (!prepared) {
          continue;
        }

        usedNames.add(uniqueName);
        const isAnimated = prepared.ext === '.gif';
        if (isAnimated) animatedCount++;
        else staticCount++;

        const id = `${packId}__${uniqueName}`;
        const asset: CachedEmojiAsset = {
          id,
          name: uniqueName,
          label: rawStem.replace(/^\d+[-_]+/, '') || rawStem,
          packId,
          packLabel,
          animated: isAnimated,
          ext: prepared.ext,
          contentType: mimeForExt(prepared.ext),
          sizeBytes: prepared.buffer.length,
          buffer: prepared.buffer,
        };
        assets.push(asset);
        byKey.set(id, asset);
      }
    } catch (err) {
      console.error(`[CHAOS FAMILY] Error reading ZIP ${zipFileName}:`, err);
    }

    summaries.push({
      id: packId,
      label: packLabel,
      fileName: zipFileName,
      totalCount: staticCount + animatedCount,
      staticCount,
      animatedCount,
    });
  }

  return { summaries, assets, byKey };
}

async function getCache(): Promise<PackCache> {
  if (cachedPacks) return cachedPacks;
  if (!loadingPromise) {
    loadingPromise = buildPackCache().then((cache) => {
      cachedPacks = cache;
      loadingPromise = null;
      return cache;
    });
  }
  return loadingPromise;
}

export async function getGithubPackSummaries(): Promise<GithubPackSummary[]> {
  const cache = await getCache();
  return cache.summaries;
}

export async function listGithubPackEmojis(
  packId = 'all'
): Promise<GithubPackEmojiItem[]> {
  const cache = await getCache();
  const cleanPack = packId.trim().toLowerCase();
  const filtered =
    cleanPack === 'all' || cleanPack === ''
      ? cache.assets
      : cache.assets.filter((a) => a.packId === cleanPack);

  return filtered.map((a) => ({
    id: a.id,
    name: a.name,
    label: a.label,
    packId: a.packId,
    packLabel: a.packLabel,
    animated: a.animated,
    ext: a.ext,
    sizeBytes: a.sizeBytes,
    previewUrl: `/api/emojis/github-preview/${encodeURIComponent(a.id)}`,
  }));
}

export async function getGithubEmojiAsset(id: string): Promise<{
  name: string;
  animated: boolean;
  contentType: string;
  buffer: Buffer;
} | null> {
  const cache = await getCache();
  const found = cache.byKey.get(id);
  if (!found) return null;
  return {
    name: found.name,
    animated: found.animated,
    contentType: found.contentType,
    buffer: found.buffer,
  };
}

export async function listGithubEmojiBuffersForPack(
  packId = 'all'
): Promise<
  Array<{
    id: string;
    name: string;
    packId: string;
    animated: boolean;
    buffer: Buffer;
  }>
> {
  const cache = await getCache();
  const cleanPack = packId.trim().toLowerCase();
  const filtered =
    cleanPack === 'all' || cleanPack === ''
      ? cache.assets
      : cache.assets.filter((a) => a.packId === cleanPack);

  return filtered.map((a) => ({
    id: a.id,
    name: a.name,
    packId: a.packId,
    animated: a.animated,
    buffer: a.buffer,
  }));
}

export async function refreshGithubPacksFromRepo(): Promise<GithubPackSummary[]> {
  cachedPacks = null;
  loadingPromise = null;
  const cache = await getCache();
  return cache.summaries;
}
