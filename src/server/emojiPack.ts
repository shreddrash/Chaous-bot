import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

export type EmojiCategory =
  | 'all'
  | 'chaos'
  | 'crazy'
  | 'kid'
  | 'dump'
  | 'edgy'
  | 'gaming';

export interface EmojiSpec {
  name: string;
  category: Exclude<EmojiCategory, 'all'>;
  label: string;
  renderSvg: (logoDataUri: string | null) => string;
}

const LOCAL_LOGO_DISK_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/3B46B13F-343C-4A58-B1C6-F137E6519EC1_19c4602d.png'
);

let cachedLogoDataUri: string | null | undefined;

function getLogoDataUri(): string | null {
  if (cachedLogoDataUri !== undefined) {
    return cachedLogoDataUri;
  }
  try {
    if (fs.existsSync(LOCAL_LOGO_DISK_PATH)) {
      const buf = fs.readFileSync(LOCAL_LOGO_DISK_PATH);
      cachedLogoDataUri = `data:image/png;base64,${buf.toString('base64')}`;
      return cachedLogoDataUri;
    }
  } catch {
    // ignore missing file
  }
  cachedLogoDataUri = null;
  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeBadgeSvg(opts: {
  bg1: string;
  bg2: string;
  border: string;
  topText: string;
  bottomText?: string;
  textColor?: string;
  accentColor?: string;
  iconSvg?: string;
}): string {
  const textColor = opts.textColor ?? '#ffffff';
  const accentColor = opts.accentColor ?? '#60a5fa';
  const hasBottom = Boolean(opts.bottomText);
  const topY = opts.iconSvg ? (hasBottom ? 84 : 96) : hasBottom ? 58 : 74;
  const topSize =
    opts.topText.length <= 3
      ? 36
      : opts.topText.length <= 5
      ? 26
      : opts.topText.length <= 7
      ? 21
      : 17;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${opts.bg1}"/>
      <stop offset="100%" stop-color="${opts.bg2}"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="26" fill="url(#g)" stroke="${opts.border}" stroke-width="5"/>
  <rect x="13" y="13" width="102" height="102" rx="20" fill="none" stroke="${accentColor}" stroke-opacity="0.35" stroke-width="2"/>
  ${opts.iconSvg ?? ''}
  <text x="64" y="${topY}" text-anchor="middle" font-family="DejaVu Sans, Arial Black, sans-serif" font-weight="900" font-size="${topSize}" fill="${textColor}" letter-spacing="0.5">${escapeXml(opts.topText)}</text>
  ${
    hasBottom
      ? `<text x="64" y="${opts.iconSvg ? 108 : 92}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800" font-size="16" fill="${accentColor}" letter-spacing="1">${escapeXml(opts.bottomText!)}</text>`
      : ''
  }
</svg>`;
}

function makeCharacterSvg(opts: {
  bg1: string;
  bg2: string;
  faceColor: string;
  border: string;
  eyes:
    | 'happy'
    | 'cool'
    | 'wide'
    | 'angry'
    | 'wink'
    | 'star'
    | 'dead'
    | 'sus'
    | 'laser'
    | 'spiral';
  mouth: 'smile' | 'grin' | 'o' | 'smirk' | 'flat' | 'cry' | 'tongue' | 'fangs';
  hat?: 'crown' | 'halo' | 'horns' | 'party' | 'cap' | 'fire';
  shape?: 'circle' | 'frog' | 'skull' | 'cat';
  tag?: string;
}): string {
  let eyesSvg = '';
  if (opts.eyes === 'happy') {
    eyesSvg = `
      <circle cx="48" cy="58" r="6" fill="#0f172a"/>
      <circle cx="80" cy="58" r="6" fill="#0f172a"/>
      <circle cx="46" cy="56" r="2" fill="#ffffff"/>
      <circle cx="78" cy="56" r="2" fill="#ffffff"/>`;
  } else if (opts.eyes === 'cool') {
    eyesSvg = `
      <rect x="34" y="48" width="26" height="15" rx="4" fill="#090d16" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="68" y="48" width="26" height="15" rx="4" fill="#090d16" stroke="#38bdf8" stroke-width="2.5"/>
      <line x1="60" y1="54" x2="68" y2="54" stroke="#38bdf8" stroke-width="3"/>`;
  } else if (opts.eyes === 'wide') {
    eyesSvg = `
      <circle cx="48" cy="56" r="10" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
      <circle cx="80" cy="56" r="10" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
      <circle cx="49" cy="56" r="4.5" fill="#0f172a"/>
      <circle cx="81" cy="56" r="4.5" fill="#0f172a"/>`;
  } else if (opts.eyes === 'angry') {
    eyesSvg = `
      <line x1="36" y1="46" x2="56" y2="55" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <line x1="92" y1="46" x2="72" y2="55" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="48" cy="60" r="6" fill="#dc2626"/>
      <circle cx="80" cy="60" r="6" fill="#dc2626"/>`;
  } else if (opts.eyes === 'wink') {
    eyesSvg = `
      <path d="M40 58 Q48 50 56 58" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
      <circle cx="80" cy="58" r="6" fill="#0f172a"/>
      <circle cx="78" cy="56" r="2" fill="#ffffff"/>`;
  } else if (opts.eyes === 'star') {
    eyesSvg = `
      <polygon points="48,47 51,54 58,54 52,59 54,66 48,62 42,66 44,59 38,54 45,54" fill="#facc15" stroke="#0f172a" stroke-width="1.5"/>
      <polygon points="80,47 83,54 90,54 84,59 86,66 80,62 74,66 76,59 70,54 77,54" fill="#facc15" stroke="#0f172a" stroke-width="1.5"/>`;
  } else if (opts.eyes === 'dead') {
    eyesSvg = `
      <line x1="41" y1="51" x2="55" y2="63" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
      <line x1="55" y1="51" x2="41" y2="63" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
      <line x1="73" y1="51" x2="87" y2="63" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
      <line x1="87" y1="51" x2="73" y2="63" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>`;
  } else if (opts.eyes === 'sus') {
    eyesSvg = `
      <rect x="37" y="53" width="21" height="7" rx="3.5" fill="#0f172a"/>
      <rect x="70" y="53" width="21" height="7" rx="3.5" fill="#0f172a"/>`;
  } else if (opts.eyes === 'laser') {
    eyesSvg = `
      <circle cx="48" cy="56" r="8" fill="#ef4444"/>
      <circle cx="80" cy="56" r="8" fill="#ef4444"/>
      <polygon points="48,56 4,40 4,74" fill="#ef4444" fill-opacity="0.85"/>
      <polygon points="80,56 124,40 124,74" fill="#ef4444" fill-opacity="0.85"/>
      <circle cx="48" cy="56" r="4" fill="#fef08a"/>
      <circle cx="80" cy="56" r="4" fill="#fef08a"/>`;
  } else if (opts.eyes === 'spiral') {
    eyesSvg = `
      <circle cx="48" cy="56" r="10" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
      <circle cx="48" cy="56" r="5.5" fill="none" stroke="#7c3aed" stroke-width="2.5"/>
      <circle cx="48" cy="56" r="2" fill="#0f172a"/>
      <circle cx="80" cy="56" r="10" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
      <circle cx="80" cy="56" r="5.5" fill="none" stroke="#7c3aed" stroke-width="2.5"/>
      <circle cx="80" cy="56" r="2" fill="#0f172a"/>`;
  }

  let mouthSvg = '';
  if (opts.mouth === 'smile') {
    mouthSvg = `<path d="M46 76 Q64 90 82 76" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>`;
  } else if (opts.mouth === 'grin') {
    mouthSvg = `<path d="M42 73 Q64 96 86 73 Z" fill="#ffffff" stroke="#0f172a" stroke-width="4"/>`;
  } else if (opts.mouth === 'o') {
    mouthSvg = `<ellipse cx="64" cy="81" rx="9" ry="12" fill="#0f172a" stroke="#ef4444" stroke-width="2"/>`;
  } else if (opts.mouth === 'smirk') {
    mouthSvg = `<path d="M48 80 Q68 84 82 74" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>`;
  } else if (opts.mouth === 'flat') {
    mouthSvg = `<line x1="46" y1="80" x2="82" y2="80" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>`;
  } else if (opts.mouth === 'cry') {
    mouthSvg = `
      <path d="M46 84 Q64 72 82 84" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <rect x="39" y="64" width="8" height="24" rx="4" fill="#38bdf8"/>
      <rect x="81" y="64" width="8" height="24" rx="4" fill="#38bdf8"/>`;
  } else if (opts.mouth === 'tongue') {
    mouthSvg = `
      <path d="M46 75 Q64 88 82 75" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
      <path d="M55 79 Q64 99 73 79 Z" fill="#fb7185" stroke="#0f172a" stroke-width="2.5"/>`;
  } else if (opts.mouth === 'fangs') {
    mouthSvg = `
      <path d="M44 74 Q64 90 84 74 Z" fill="#0f172a"/>
      <polygon points="48,74 53,84 58,74" fill="#ffffff"/>
      <polygon points="70,74 75,84 80,74" fill="#ffffff"/>`;
  }

  let hatSvg = '';
  if (opts.hat === 'crown') {
    hatSvg = `<polygon points="38,32 45,12 56,24 64,10 72,24 83,12 90,32" fill="#facc15" stroke="#ca8a04" stroke-width="3"/>`;
  } else if (opts.hat === 'halo') {
    hatSvg = `<ellipse cx="64" cy="19" rx="26" ry="7" fill="none" stroke="#fde047" stroke-width="5"/>`;
  } else if (opts.hat === 'horns') {
    hatSvg = `
      <path d="M36 36 Q24 14 40 16 Q42 26 48 30 Z" fill="#ef4444" stroke="#0f172a" stroke-width="2"/>
      <path d="M92 36 Q104 14 88 16 Q86 26 80 30 Z" fill="#ef4444" stroke="#0f172a" stroke-width="2"/>`;
  } else if (opts.hat === 'party') {
    hatSvg = `<polygon points="50,30 64,6 78,30" fill="#ec4899" stroke="#facc15" stroke-width="3"/>`;
  } else if (opts.hat === 'cap') {
    hatSvg = `<path d="M34 34 Q64 12 94 34 Z" fill="#2563eb"/><rect x="64" y="29" width="38" height="7" rx="3" fill="#1d4ed8"/>`;
  } else if (opts.hat === 'fire') {
    hatSvg = `<path d="M40 34 Q46 10 56 26 Q64 4 74 26 Q84 10 88 34 Z" fill="#f97316" stroke="#fde047" stroke-width="2"/>`;
  }

  let baseShape = `<circle cx="64" cy="66" r="38" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>`;
  if (opts.shape === 'frog') {
    baseShape = `
      <circle cx="48" cy="40" r="14" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>
      <circle cx="80" cy="40" r="14" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>
      <ellipse cx="64" cy="68" rx="40" ry="33" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>`;
  } else if (opts.shape === 'cat') {
    baseShape = `
      <polygon points="30,48 38,20 56,36" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>
      <polygon points="98,48 90,20 72,36" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>
      <circle cx="64" cy="66" r="36" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>`;
  } else if (opts.shape === 'skull') {
    baseShape = `
      <circle cx="64" cy="58" r="34" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>
      <rect x="46" y="76" width="36" height="20" rx="6" fill="${opts.faceColor}" stroke="#0f172a" stroke-width="3"/>`;
  }

  const tagSvg = opts.tag
    ? `<rect x="18" y="96" width="92" height="24" rx="8" fill="#090d16" stroke="${opts.border}" stroke-width="2.5"/><text x="64" y="113" text-anchor="middle" font-family="DejaVu Sans, Arial Black, sans-serif" font-weight="900" font-size="14" fill="#ffffff">${escapeXml(opts.tag)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${opts.bg1}"/>
      <stop offset="100%" stop-color="${opts.bg2}"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#bg)" stroke="${opts.border}" stroke-width="4"/>
  ${baseShape}
  ${eyesSvg}
  ${mouthSvg}
  ${hatSvg}
  ${tagSvg}
</svg>`;
}

const CROWN_ICON = `<polygon points="40,48 46,24 57,38 64,20 71,38 82,24 88,48" fill="#facc15" stroke="#fef08a" stroke-width="2"/>`;
const STAR_ICON = `<polygon points="64,18 70,34 87,34 73,44 78,60 64,50 50,60 55,44 41,34 58,34" fill="#facc15"/>`;
const BOLT_ICON = `<polygon points="70,18 46,52 62,52 56,74 82,40 66,40" fill="#38bdf8"/>`;
const FLAME_ICON = `<path d="M64 16 C76 30 86 40 82 56 C78 68 50 68 46 56 C42 42 54 34 56 26 C59 34 64 26 64 16 Z" fill="#f97316"/>`;
const SHIELD_ICON = `<path d="M64 18 L86 26 V46 C86 60 64 70 64 70 C64 70 42 60 42 46 V26 Z" fill="#2563eb" stroke="#93c5fd" stroke-width="3"/>`;

function buildEmojiCatalog(): EmojiSpec[] {
  const list: EmojiSpec[] = [];

  // 1. CHAOS & Bot Logo Pack (16 emojis — top priority)
  list.push(
    {
      name: 'chaos_logo',
      category: 'chaos',
      label: 'CHAOS Bot Logo',
      renderSvg: (logo) =>
        logo
          ? `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="22" fill="#050810"/><image href="${logo}" x="2" y="2" width="124" height="124" preserveAspectRatio="xMidYMid slice"/></svg>`
          : makeBadgeSvg({
              bg1: '#0f172a',
              bg2: '#1d4ed8',
              border: '#38bdf8',
              topText: 'CHAOS',
              bottomText: 'FAMILY',
              iconSvg: CROWN_ICON,
            }),
    },
    {
      name: 'chaos_logo_gold',
      category: 'chaos',
      label: 'CHAOS Gold Crest',
      renderSvg: (logo) =>
        logo
          ? `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect x="4" y="4" width="120" height="120" rx="26" fill="#090d16" stroke="#facc15" stroke-width="6"/><image href="${logo}" x="10" y="10" width="108" height="108" preserveAspectRatio="xMidYMid slice"/></svg>`
          : makeBadgeSvg({
              bg1: '#1e1b4b',
              bg2: '#854d0e',
              border: '#facc15',
              topText: 'CHAOS',
              bottomText: 'GOLD',
              iconSvg: CROWN_ICON,
            }),
    },
    {
      name: 'chaos_logo_fire',
      category: 'chaos',
      label: 'CHAOS Flame Crest',
      renderSvg: (logo) =>
        logo
          ? `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect x="4" y="4" width="120" height="120" rx="26" fill="#090d16" stroke="#3b82f6" stroke-width="6"/><image href="${logo}" x="10" y="10" width="108" height="108" preserveAspectRatio="xMidYMid slice"/></svg>`
          : makeBadgeSvg({
              bg1: '#090d16',
              bg2: '#1d4ed8',
              border: '#60a5fa',
              topText: 'CHAOS',
              bottomText: 'FIRE',
              iconSvg: FLAME_ICON,
            }),
    },
    {
      name: 'chaos_on_top',
      category: 'chaos',
      label: 'CHAOS ON TOP',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#0f172a',
          bg2: '#1d4ed8',
          border: '#facc15',
          topText: 'CHAOS',
          bottomText: 'ON TOP',
          accentColor: '#facc15',
          iconSvg: CROWN_ICON,
        }),
    },
    {
      name: 'chaos_family',
      category: 'chaos',
      label: 'CHAOS FAMILY',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#090d16',
          bg2: '#1e3a8a',
          border: '#3b82f6',
          topText: 'CHAOS',
          bottomText: 'FAMILY',
          accentColor: '#93c5fd',
          iconSvg: SHIELD_ICON,
        }),
    },
    {
      name: 'legend_sahp',
      category: 'chaos',
      label: 'LEGEND FOR SAHP',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#0f172a',
          bg2: '#1e40af',
          border: '#facc15',
          topText: 'LEGEND',
          bottomText: 'SAHP',
          accentColor: '#fde047',
          iconSvg: STAR_ICON,
        }),
    },
    {
      name: 'sahp_patrol',
      category: 'chaos',
      label: 'SAHP Shield',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#172554',
          bg2: '#0f172a',
          border: '#facc15',
          topText: 'SAHP',
          bottomText: 'UNIT',
          accentColor: '#facc15',
          iconSvg: SHIELD_ICON,
        }),
    },
    {
      name: 'chaos_crown',
      category: 'chaos',
      label: 'CHAOS Crown',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#111827',
          bg2: '#1e3a8a',
          border: '#facc15',
          topText: 'KING',
          bottomText: 'CHAOS',
          accentColor: '#facc15',
          iconSvg: CROWN_ICON,
        }),
    },
    {
      name: 'chaos_bolt',
      category: 'chaos',
      label: 'CHAOS Power',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#090d16',
          bg2: '#0284c7',
          border: '#38bdf8',
          topText: 'CHAOS',
          bottomText: 'OP',
          accentColor: '#38bdf8',
          iconSvg: BOLT_ICON,
        }),
    },
    {
      name: 'chaos_boss',
      category: 'chaos',
      label: 'CHAOS BOSS',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#18181b',
          bg2: '#1e3a8a',
          border: '#facc15',
          topText: 'BOSS',
          bottomText: 'CHAOS',
          accentColor: '#facc15',
        }),
    },
    {
      name: 'chaos_mvp',
      category: 'chaos',
      label: 'CHAOS MVP',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#0f172a',
          bg2: '#2563eb',
          border: '#93c5fd',
          topText: 'MVP',
          bottomText: 'CHAOS',
          accentColor: '#fde047',
          iconSvg: STAR_ICON,
        }),
    },
    {
      name: 'chaos_aura',
      category: 'chaos',
      label: 'CHAOS AURA',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#020617',
          bg2: '#1d4ed8',
          border: '#60a5fa',
          topText: 'AURA',
          bottomText: '+9999',
          accentColor: '#38bdf8',
        }),
    },
    {
      name: 'chaos_og',
      category: 'chaos',
      label: 'CHAOS OG',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#090d16',
          bg2: '#1e293b',
          border: '#facc15',
          topText: 'OG',
          bottomText: 'CHAOS',
          accentColor: '#facc15',
        }),
    },
    {
      name: 'chaos_verified',
      category: 'chaos',
      label: 'CHAOS Verified',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#064e3b',
          bg2: '#065f46',
          border: '#34d399',
          topText: 'REAL',
          bottomText: 'CHAOS',
          accentColor: '#a7f3d0',
        }),
    },
    {
      name: 'chaos_owner',
      category: 'chaos',
      label: 'CHAOS Owner',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#451a03',
          bg2: '#1e293b',
          border: '#facc15',
          topText: 'OWNER',
          bottomText: 'CHAOS',
          accentColor: '#fde047',
          iconSvg: CROWN_ICON,
        }),
    },
    {
      name: 'chaos_legend',
      category: 'chaos',
      label: 'CHAOS Legend',
      renderSvg: () =>
        makeBadgeSvg({
          bg1: '#0f172a',
          bg2: '#1d4ed8',
          border: '#facc15',
          topText: 'LEGEND',
          bottomText: 'CHAOS',
          accentColor: '#facc15',
        }),
    }
  );

  // 2. CRAZY Pack — Wild Laser Eyes, Pepe-style Frogs, Laser Cats, Crazy Skulls (20 emojis)
  const crazySpecs: Array<{
    name: string;
    label: string;
    bg1: string;
    bg2: string;
    face: string;
    border: string;
    eyes: 'laser' | 'spiral' | 'wide' | 'angry' | 'cool' | 'star' | 'dead' | 'sus';
    mouth: 'grin' | 'o' | 'smirk' | 'fangs' | 'tongue' | 'cry' | 'flat';
    hat?: 'crown' | 'horns' | 'fire' | 'party';
    shape?: 'circle' | 'frog' | 'skull' | 'cat';
    tag?: string;
  }> = [
    { name: 'crazy_laser_skull', label: 'Laser Skull', bg1: '#090d16', bg2: '#7f1d1d', face: '#f8fafc', border: '#ef4444', eyes: 'laser', mouth: 'fangs', hat: 'fire', shape: 'skull', tag: 'CRAZY' },
    { name: 'crazy_pepe_hype', label: 'Hype Frog', bg1: '#064e3b', bg2: '#16a34a', face: '#4ade80', border: '#86efac', eyes: 'star', mouth: 'grin', shape: 'frog', tag: 'LFG!' },
    { name: 'crazy_pepe_laser', label: 'Laser Frog', bg1: '#090d16', bg2: '#991b1b', face: '#22c55e', border: '#ef4444', eyes: 'laser', mouth: 'o', shape: 'frog', tag: 'REEE' },
    { name: 'crazy_pepe_king', label: 'King Frog', bg1: '#1e3a8a', bg2: '#1d4ed8', face: '#4ade80', border: '#facc15', eyes: 'cool', mouth: 'smirk', hat: 'crown', shape: 'frog', tag: 'KING' },
    { name: 'crazy_pepe_cry', label: 'Crying Frog', bg1: '#172554', bg2: '#1e40af', face: '#4ade80', border: '#60a5fa', eyes: 'wide', mouth: 'cry', shape: 'frog', tag: 'PAIN' },
    { name: 'crazy_cat_laser', label: 'Laser Cat', bg1: '#3b0764', bg2: '#9333ea', face: '#fbbf24', border: '#e879f9', eyes: 'laser', mouth: 'fangs', shape: 'cat', tag: 'MEOW' },
    { name: 'crazy_cat_sus', label: 'Sus Cat', bg1: '#1e293b', bg2: '#334155', face: '#cbd5e1', border: '#38bdf8', eyes: 'sus', mouth: 'flat', shape: 'cat', tag: 'HUH?' },
    { name: 'crazy_mindblown', label: 'Mind Blown', bg1: '#7c2d12', bg2: '#ea580c', face: '#fde047', border: '#fb923c', eyes: 'spiral', mouth: 'o', hat: 'fire', tag: 'BOOM' },
    { name: 'crazy_demon_grin', label: 'Demon Grin', bg1: '#450a0a', bg2: '#dc2626', face: '#f87171', border: '#fca5a5', eyes: 'angry', mouth: 'fangs', hat: 'horns', tag: 'DEVIL' },
    { name: 'crazy_hypno', label: 'Hypno Spin', bg1: '#312e81', bg2: '#6d28d9', face: '#fde047', border: '#c4b5fd', eyes: 'spiral', mouth: 'tongue', tag: 'TRIPPY' },
    { name: 'crazy_skull_crown', label: 'Chaos Skull', bg1: '#090d16', bg2: '#1e3a8a', face: '#ffffff', border: '#38bdf8', eyes: 'angry', mouth: 'fangs', hat: 'crown', shape: 'skull', tag: 'SAHP' },
    { name: 'crazy_skull_dead', label: 'Dead Skull', bg1: '#18181b', bg2: '#27272a', face: '#e2e8f0', border: '#94a3b8', eyes: 'dead', mouth: 'flat', shape: 'skull', tag: 'DEAD' },
    { name: 'crazy_pog_star', label: 'Mega Pog', bg1: '#be185d', bg2: '#e11d48', face: '#fde047', border: '#fda4af', eyes: 'star', mouth: 'o', tag: 'POG!' },
    { name: 'crazy_rage_fire', label: 'Super Rage', bg1: '#7f1d1d', bg2: '#b91c1c', face: '#fca5a5', border: '#facc15', eyes: 'laser', mouth: 'o', hat: 'fire', tag: 'RAGE' },
    { name: 'crazy_cat_cool', label: 'Cool Cat', bg1: '#0f172a', bg2: '#0284c7', face: '#fdba74', border: '#38bdf8', eyes: 'cool', mouth: 'smirk', hat: 'crown', shape: 'cat', tag: 'DRIP' },
    { name: 'crazy_frog_toxic', label: 'Toxic Frog', bg1: '#14532d', bg2: '#15803d', face: '#a3e635', border: '#bef264', eyes: 'angry', mouth: 'grin', shape: 'frog', tag: 'TOXIC' },
    { name: 'crazy_clown_fire', label: 'Chaos Clown', bg1: '#881337', bg2: '#be123c', face: '#ffffff', border: '#facc15', eyes: 'spiral', mouth: 'grin', hat: 'party', tag: 'BOZO' },
    { name: 'crazy_ghost_laser', label: 'Ghost Laser', bg1: '#0f172a', bg2: '#334155', face: '#f1f5f9', border: '#38bdf8', eyes: 'laser', mouth: 'o', tag: 'BOO!' },
    { name: 'crazy_sigma_cat', label: 'Sigma Cat', bg1: '#090d16', bg2: '#1e40af', face: '#e2e8f0', border: '#60a5fa', eyes: 'cool', mouth: 'flat', shape: 'cat', tag: 'SIGMA' },
    { name: 'crazy_chaos_frog', label: 'CHAOS Frog', bg1: '#090d16', bg2: '#1d4ed8', face: '#4ade80', border: '#facc15', eyes: 'laser', mouth: 'grin', hat: 'crown', shape: 'frog', tag: 'CHAOS' },
  ];

  for (const cs of crazySpecs) {
    list.push({
      name: cs.name,
      category: 'crazy',
      label: cs.label,
      renderSvg: () =>
        makeCharacterSvg({
          bg1: cs.bg1,
          bg2: cs.bg2,
          faceColor: cs.face,
          border: cs.border,
          eyes: cs.eyes,
          mouth: cs.mouth,
          hat: cs.hat,
          shape: cs.shape,
          tag: cs.tag,
        }),
    });
  }

  // 3. Cute / Kid-Friendly Pack (24 emojis)
  const kidFaces: Array<{
    name: string;
    label: string;
    bg1: string;
    bg2: string;
    face: string;
    border: string;
    eyes: 'happy' | 'cool' | 'wide' | 'wink' | 'star';
    mouth: 'smile' | 'grin' | 'tongue' | 'o';
    hat?: 'crown' | 'halo' | 'party' | 'cap';
    tag?: string;
  }> = [
    { name: 'kid_happy', label: 'Happy Face', bg1: '#0369a1', bg2: '#0284c7', face: '#fde047', border: '#7dd3fc', eyes: 'happy', mouth: 'grin' },
    { name: 'kid_cool', label: 'Cool Kid', bg1: '#1e3a8a', bg2: '#2563eb', face: '#facc15', border: '#60a5fa', eyes: 'cool', mouth: 'smile', hat: 'cap' },
    { name: 'kid_star', label: 'Star Eyes', bg1: '#4c1d95', bg2: '#7c3aed', face: '#fde047', border: '#c4b5fd', eyes: 'star', mouth: 'grin' },
    { name: 'kid_party', label: 'Party Time', bg1: '#be185d', bg2: '#db2777', face: '#fde047', border: '#f9a8d4', eyes: 'happy', mouth: 'grin', hat: 'party', tag: 'YAY' },
    { name: 'kid_wink', label: 'Friendly Wink', bg1: '#047857', bg2: '#10b981', face: '#fde047', border: '#6ee7b7', eyes: 'wink', mouth: 'tongue' },
    { name: 'kid_angel', label: 'Angel Smile', bg1: '#0f766e', bg2: '#14b8a6', face: '#fef08a', border: '#99f6e4', eyes: 'happy', mouth: 'smile', hat: 'halo' },
    { name: 'kid_wow', label: 'Wow Face', bg1: '#b45309', bg2: '#d97706', face: '#fde047', border: '#fcd34d', eyes: 'wide', mouth: 'o', tag: 'WOW' },
    { name: 'kid_king', label: 'Mini King', bg1: '#1e293b', bg2: '#334155', face: '#fde047', border: '#facc15', eyes: 'happy', mouth: 'smile', hat: 'crown' },
    { name: 'kid_gg', label: 'Cute GG', bg1: '#065f46', bg2: '#059669', face: '#fde047', border: '#6ee7b7', eyes: 'happy', mouth: 'grin', tag: 'GG!' },
    { name: 'kid_hi', label: 'Wave Hi', bg1: '#1d4ed8', bg2: '#3b82f6', face: '#fde047', border: '#93c5fd', eyes: 'wink', mouth: 'smile', tag: 'HI!' },
    { name: 'kid_lol', label: 'Cute LOL', bg1: '#7c2d12', bg2: '#ea580c', face: '#fde047', border: '#fdba74', eyes: 'happy', mouth: 'grin', tag: 'LOL' },
    { name: 'kid_pro', label: 'Mini Pro', bg1: '#0f172a', bg2: '#0284c7', face: '#fde047', border: '#38bdf8', eyes: 'cool', mouth: 'grin', tag: 'PRO' },
  ];

  for (const kf of kidFaces) {
    list.push({
      name: kf.name,
      category: 'kid',
      label: kf.label,
      renderSvg: () =>
        makeCharacterSvg({
          bg1: kf.bg1,
          bg2: kf.bg2,
          faceColor: kf.face,
          border: kf.border,
          eyes: kf.eyes,
          mouth: kf.mouth,
          hat: kf.hat,
          tag: kf.tag,
        }),
    });
  }

  const kidBadges: Array<[string, string, string, string, string, string]> = [
    ['kid_fun', 'SO FUN', '#2563eb', '#38bdf8', 'FUN', 'TIME'],
    ['kid_nice', 'NICE!', '#059669', '#34d399', 'NICE', 'WORK'],
    ['kid_yay', 'YAY!', '#db2777', '#f472b6', 'YAY!', 'PARTY'],
    ['kid_boom', 'BOOM!', '#ea580c', '#fbbf24', 'BOOM', 'POP!'],
    ['kid_best', 'BESTIE', '#7c3aed', '#c084fc', 'BEST', 'FRIEND'],
    ['kid_hug', 'HUG!', '#e11d48', '#fda4af', 'BIG', 'HUG'],
    ['kid_luck', 'LUCKY', '#16a34a', '#86efac', 'GOOD', 'LUCK'],
    ['kid_gold', 'GOLD STAR', '#ca8a04', '#fde047', 'GOLD', 'STAR'],
    ['kid_zoom', 'ZOOM!', '#0284c7', '#7dd3fc', 'ZOOM', 'FAST'],
    ['kid_candy', 'SWEET', '#db2777', '#f9a8d4', 'SWEET', 'TREAT'],
    ['kid_sleep', 'SLEEPY', '#334155', '#94a3b8', 'ZZZ', 'SLEEP'],
    ['kid_hero', 'HERO', '#1d4ed8', '#facc15', 'SUPER', 'HERO'],
  ];

  for (const [name, label, bg1, border, topText, bottomText] of kidBadges) {
    list.push({
      name,
      category: 'kid',
      label,
      renderSvg: () =>
        makeBadgeSvg({
          bg1,
          bg2: '#0f172a',
          border,
          topText,
          bottomText,
          accentColor: border,
          iconSvg: STAR_ICON,
        }),
    });
  }

  // 4. Dump / Meme / Reaction Pack (28 emojis)
  const dumpFaces: Array<{
    name: string;
    label: string;
    bg1: string;
    bg2: string;
    face: string;
    border: string;
    eyes: 'dead' | 'sus' | 'wide' | 'angry' | 'happy' | 'cool';
    mouth: 'flat' | 'cry' | 'o' | 'smirk' | 'grin' | 'tongue';
    hat?: 'party' | 'horns';
    tag?: string;
  }> = [
    { name: 'dump_rip', label: 'RIP', bg1: '#18181b', bg2: '#27272a', face: '#e4e4e7', border: '#a1a1aa', eyes: 'dead', mouth: 'flat', tag: 'R.I.P' },
    { name: 'dump_sus', label: 'SUS', bg1: '#7f1d1d', bg2: '#dc2626', face: '#fde047', border: '#fca5a5', eyes: 'sus', mouth: 'flat', tag: 'SUS' },
    { name: 'dump_bruh', label: 'BRUH', bg1: '#1e293b', bg2: '#475569', face: '#fde047', border: '#94a3b8', eyes: 'sus', mouth: 'smirk', tag: 'BRUH' },
    { name: 'dump_cry', label: 'SOBBING', bg1: '#1e3a8a', bg2: '#2563eb', face: '#fde047', border: '#60a5fa', eyes: 'wide', mouth: 'cry', tag: 'CRY' },
    { name: 'dump_clown', label: 'CLOWN', bg1: '#9f1239', bg2: '#e11d48', face: '#ffffff', border: '#fda4af', eyes: 'wide', mouth: 'grin', hat: 'party', tag: 'CLOWN' },
    { name: 'dump_sweat', label: 'SWEAT', bg1: '#0f172a', bg2: '#1e40af', face: '#fde047', border: '#38bdf8', eyes: 'wide', mouth: 'o', tag: 'UH OH' },
    { name: 'dump_smirk', label: 'SMIRK', bg1: '#312e81', bg2: '#4338ca', face: '#fde047', border: '#a5b4fc', eyes: 'cool', mouth: 'smirk', tag: 'HEH' },
    { name: 'dump_rage', label: 'RAGE', bg1: '#450a0a', bg2: '#b91c1c', face: '#f87171', border: '#ef4444', eyes: 'angry', mouth: 'o', hat: 'horns', tag: 'MAD' },
    { name: 'dump_bonk', label: 'BONK', bg1: '#713f12', bg2: '#ca8a04', face: '#fde047', border: '#fde047', eyes: 'dead', mouth: 'tongue', tag: 'BONK' },
    { name: 'dump_npc', label: 'NPC', bg1: '#18181b', bg2: '#3f3f46', face: '#cbd5e1', border: '#64748b', eyes: 'sus', mouth: 'flat', tag: 'NPC' },
  ];

  for (const df of dumpFaces) {
    list.push({
      name: df.name,
      category: 'dump',
      label: df.label,
      renderSvg: () =>
        makeCharacterSvg({
          bg1: df.bg1,
          bg2: df.bg2,
          faceColor: df.face,
          border: df.border,
          eyes: df.eyes,
          mouth: df.mouth,
          hat: df.hat,
          tag: df.tag,
        }),
    });
  }

  const dumpBadges: Array<[string, string, string, string, string, string]> = [
    ['dump_cap', 'CAP', '#1d4ed8', '#60a5fa', 'CAP!', 'FAKE'],
    ['dump_nocap', 'NO CAP', '#059669', '#34d399', 'NO CAP', 'FACTS'],
    ['dump_stonks', 'STONKS', '#15803d', '#4ade80', 'STONKS', 'UP!'],
    ['dump_trash', 'TRASH', '#334155', '#94a3b8', 'TRASH', 'DUMP'],
    ['dump_brain', 'BIG BRAIN', '#7c3aed', '#c4b5fd', 'BIG', 'BRAIN'],
    ['dump_lmao', 'LMAO', '#ea580c', '#fdba74', 'LMAO', 'DEAD'],
    ['dump_kek', 'KEKW', '#0284c7', '#7dd3fc', 'KEKW', 'HAHA'],
    ['dump_cope', 'COPE', '#be123c', '#fda4af', 'COPE', 'HARDER'],
    ['dump_ratio', 'RATIO', '#4338ca', '#818cf8', 'RATIO', '+ L'],
    ['dump_big_w', 'BIG W', '#16a34a', '#4ade80', 'BIG W', 'WIN'],
    ['dump_big_l', 'BIG L', '#dc2626', '#f87171', 'BIG L', 'LOSS'],
    ['dump_press_f', 'PRESS F', '#27272a', '#a1a1aa', 'F', 'RESPECT'],
    ['dump_ez', 'EZ', '#0284c7', '#38bdf8', 'EZ', 'CLAP'],
    ['dump_afk', 'AFK', '#475569', '#cbd5e1', 'AFK', 'BRB'],
    ['dump_lag', '999 PING', '#b91c1c', '#fca5a5', 'LAG', '999MS'],
    ['dump_oof', 'OOF', '#9a3412', '#fb923c', 'OOF!', 'SIZE L'],
    ['dump_yikes', 'YIKES', '#a16207', '#fde047', 'YIKES', 'BRO'],
    ['dump_based', 'BASED', '#1d4ed8', '#93c5fd', 'BASED', 'TRUE'],
  ];

  for (const [name, label, bg1, border, topText, bottomText] of dumpBadges) {
    list.push({
      name,
      category: 'dump',
      label,
      renderSvg: () =>
        makeBadgeSvg({
          bg1,
          bg2: '#090d16',
          border,
          topText,
          bottomText,
          accentColor: border,
        }),
    });
  }

  // 5. Savage / Edgy / Mature-Humor SFW Pack (22 emojis)
  const edgyBadges: Array<[string, string, string, string, string, string]> = [
    ['edgy_100', '100% REAL', '#991b1b', '#f87171', '100%', 'REAL'],
    ['edgy_devil', 'DEVIL MODE', '#7f1d1d', '#ef4444', 'DEVIL', 'MODE'],
    ['edgy_fire', 'ON FIRE', '#9a3412', '#fb923c', 'FIRE', 'LIT'],
    ['edgy_sigma', 'SIGMA', '#0f172a', '#60a5fa', 'SIGMA', 'RULE'],
    ['edgy_toxic', 'TOXIC', '#14532d', '#4ade80', 'TOXIC', 'ALERT'],
    ['edgy_cash', 'CASH ONLY', '#065f46', '#34d399', '$$$', 'CASH'],
    ['edgy_ko', 'K.O.', '#991b1b', '#facc15', 'K.O!', 'DOWN'],
    ['edgy_danger', 'DANGER', '#b91c1c', '#fde047', 'DANGER', 'ZONE'],
    ['edgy_ban', 'BAN HAMMER', '#7f1d1d', '#fca5a5', 'BANNED', 'GONE'],
    ['edgy_savage', 'SAVAGE', '#1e1b4b', '#f43f5e', 'SAVAGE', 'AF'],
    ['edgy_cold', 'ICE COLD', '#0c4a6e', '#38bdf8', 'COLD', 'ICE'],
    ['edgy_goat', 'THE GOAT', '#854d0e', '#facc15', 'GOAT', '#1'],
    ['edgy_wanted', 'WANTED', '#78350f', '#fbbf24', 'WANTED', 'SAHP'],
    ['edgy_vip', 'VIP ACCESS', '#3b0764', '#e879f9', 'V.I.P', 'ONLY'],
    ['edgy_flex', 'FLEX', '#1e3a8a', '#60a5fa', 'FLEX', 'HARD'],
    ['edgy_menace', 'MENACE', '#450a0a', '#f87171', 'MENACE', 'ALERT'],
    ['edgy_smoke', 'NO SMOKE', '#27272a', '#94a3b8', 'SMOKE', 'CHECK'],
    ['edgy_lock', 'LOCKED IN', '#0f172a', '#38bdf8', 'LOCKED', 'IN'],
    ['edgy_rich', 'LOADED', '#064e3b', '#facc15', 'RICH', 'VIP'],
    ['edgy_heat', 'HEAT', '#9a3412', '#f97316', 'HEAT', 'UP'],
    ['edgy_roast', 'ROASTED', '#7c2d12', '#fb923c', 'ROAST', 'COOKED'],
    ['edgy_demon', 'DEMON TIME', '#4c0519', '#fb7185', 'DEMON', 'TIME'],
  ];

  for (const [name, label, bg1, border, topText, bottomText] of edgyBadges) {
    list.push({
      name,
      category: 'edgy',
      label,
      renderSvg: () =>
        makeBadgeSvg({
          bg1,
          bg2: '#090d16',
          border,
          topText,
          bottomText,
          accentColor: border,
          iconSvg: FLAME_ICON,
        }),
    });
  }

  // 6. Gaming & SAHP Patrol Pack (20 emojis)
  const gamingBadges: Array<[string, string, string, string, string, string]> = [
    ['game_ggwp', 'GG WP', '#1d4ed8', '#60a5fa', 'GG WP', 'GAME'],
    ['game_squad', 'SQUAD UP', '#0f172a', '#38bdf8', 'SQUAD', 'UP'],
    ['game_clutch', 'CLUTCH', '#b45309', '#facc15', 'CLUTCH', '1V5'],
    ['game_ace', 'ACE', '#7c3aed', '#c084fc', 'ACE!', 'CLEAN'],
    ['game_patrol', 'PATROL', '#1e3a8a', '#facc15', 'PATROL', 'SAHP'],
    ['game_siren', 'SIREN', '#dc2626', '#60a5fa', 'WEE', 'WOO'],
    ['game_radar', 'RADAR', '#065f46', '#34d399', 'RADAR', 'LOCK'],
    ['game_radio', '10-4 COPY', '#1e293b', '#38bdf8', '10-4', 'COPY'],
    ['game_backup', 'BACKUP', '#b91c1c', '#fde047', 'CODE 3', 'BACKUP'],
    ['game_nitro', 'NITRO', '#0284c7', '#38bdf8', 'NITRO', 'BOOST'],
    ['game_carry', 'CARRY', '#15803d', '#86efac', 'CARRY', 'TEAM'],
    ['game_rankup', 'RANK UP', '#ca8a04', '#fde047', 'RANK', 'UP!'],
    ['game_dub', 'DUB', '#16a34a', '#4ade80', 'DUB', 'CITY'],
    ['game_live', 'LIVE', '#dc2626', '#fca5a5', 'LIVE', 'NOW'],
    ['game_vc', 'JOIN VC', '#4338ca', '#a5b4fc', 'JOIN', 'VC'],
    ['game_ready', 'READY', '#059669', '#6ee7b7', 'READY', 'GO!'],
    ['game_aim', 'LOCK ON', '#991b1b', '#f87171', 'AIM', 'LOCK'],
    ['game_speed', 'MAX SPEED', '#0369a1', '#7dd3fc', '200+', 'MPH'],
    ['game_chase', 'PURSUIT', '#172554', '#facc15', 'CHASE', 'ACTIVE'],
    ['game_win', 'VICTORY', '#1e40af', '#fde047', 'WIN', 'CHAMPS'],
  ];

  for (const [name, label, bg1, border, topText, bottomText] of gamingBadges) {
    list.push({
      name,
      category: 'gaming',
      label,
      renderSvg: () =>
        makeBadgeSvg({
          bg1,
          bg2: '#090d16',
          border,
          topText,
          bottomText,
          accentColor: border,
          iconSvg: BOLT_ICON,
        }),
    });
  }

  return list;
}

const EMOJI_CATALOG = buildEmojiCatalog();

export function listEmojiCatalog(category: EmojiCategory = 'all'): Array<{
  name: string;
  category: string;
  label: string;
}> {
  const filtered =
    category === 'all'
      ? EMOJI_CATALOG
      : EMOJI_CATALOG.filter((e) => e.category === category);
  return filtered.map(({ name, category: cat, label }) => ({
    name,
    category: cat,
    label,
  }));
}

export function renderEmojiPng(specName: string): {
  name: string;
  category: string;
  buffer: Buffer;
} {
  const spec = EMOJI_CATALOG.find((e) => e.name === specName);
  if (!spec) {
    throw new Error(`Unknown emoji spec "${specName}".`);
  }
  const logoUri = getLogoDataUri();
  const svg = spec.renderSvg(logoUri);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 128 },
  });
  const pngData = resvg.render();
  const buffer = Buffer.from(pngData.asPng());
  return {
    name: spec.name,
    category: spec.category,
    buffer,
  };
}

export function getEmojiSpecsForCategory(
  category: EmojiCategory = 'all'
): EmojiSpec[] {
  if (category === 'all') {
    return EMOJI_CATALOG;
  }
  return EMOJI_CATALOG.filter((e) => e.category === category);
}
