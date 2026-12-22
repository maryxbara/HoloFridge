/**
 * Share images for a library recipe (Dec 2026, Mariia): the link preview that
 * WhatsApp, Telegram and iMessage show (1200×630), an Instagram post (4:5) and
 * a story (9:16), each in light and dark. Drawn with sharp from the recipe's
 * own photo, Holo Fridge's logo and character, and Inter, which ships with the
 * backend so every server draws the same letters.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export type CardKind = 'og' | 'post' | 'story';
export type CardTheme = 'light' | 'dark';

export interface CardRecipe {
  title: string;
  image: string | null;
  minutes: number | null;
  kcal: number | null;
  protein: number | null;
}
export interface CardLabels { eyebrow: string; min: string; kcal: string; protein: string; per: string; time: string; tonight: string; tap: string; tapSub: string; band: string; foot: string }

/* ── Assets and fonts ──────────────────────────────────────────────────── */

function assetDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'assets/share'),
    path.resolve(process.cwd(), 'backend/assets/share'),
    path.resolve(here, '../../assets/share'),
    path.resolve(here, '../../../assets/share'),
  ];
  return candidates.find((d) => fs.existsSync(path.join(d, 'logo.png'))) ?? candidates[0]!;
}
const DIR = assetDir();

/**
 * Points fontconfig at the bundled Inter before the first text is drawn. A
 * server without Inter would otherwise fall back to whatever sans it has.
 */
let fontsReady = false;
function ensureFonts() {
  if (fontsReady) return;
  fontsReady = true;
  try {
    const conf = path.join(os.tmpdir(), 'holo-share-fonts.conf');
    fs.writeFileSync(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${DIR}</dir><include ignore_missing="yes">/etc/fonts/fonts.conf</include><cachedir>${path.join(os.tmpdir(), 'holo-fc-cache')}</cachedir></fontconfig>`);
    if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = conf;
  } catch (e) {
    console.warn('[shareCards] fonts', (e as Error).message);
  }
}

const assetCache = new Map<string, Buffer>();
const asset = (name: string) => {
  let b = assetCache.get(name);
  if (!b) { b = fs.readFileSync(path.join(DIR, name)); assetCache.set(name, b); }
  return b;
};

/* ── Photo fetch, cached ───────────────────────────────────────────────── */

const photoCache = new Map<string, { at: number; buf: Buffer }>();
async function photo(url: string | null): Promise<Buffer | null> {
  if (!url) return null;
  const hit = photoCache.get(url);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.buf;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 12 * 1024 * 1024) return null;
    if (photoCache.size > 60) photoCache.delete(photoCache.keys().next().value as string);
    photoCache.set(url, { at: Date.now(), buf });
    return buf;
  } catch {
    return null;
  }
}

/* ── Text ──────────────────────────────────────────────────────────────── */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** Greedy wrap by an average Inter SemiBold advance; good to a few percent, and lines get room to spare. */
function wrap(text: string, size: number, width: number, maxLines: number): string[] {
  const per = size * 0.54;
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length * per <= width || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/[,.;:]?$/, '')}…`;
    return kept;
  }
  return lines;
}
/** The title, its last word in the Holo turquoise gradient, as on holofridge.com. */
function titleSvg(lines: string[], x: number, y: number, size: number, lh: number, ink: string, grad: string): string {
  return lines.map((ln, i) => {
    const isLast = i === lines.length - 1;
    const sp = ln.lastIndexOf(' ');
    const head = isLast && sp > 0 ? ln.slice(0, sp + 1) : isLast ? '' : ln;
    const tail = isLast ? (sp > 0 ? ln.slice(sp + 1) : ln) : '';
    return `<text x="${x}" y="${y + i * lh}" font-family="Inter" font-weight="600" font-size="${size}" letter-spacing="${(-0.045 * size).toFixed(1)}" fill="${ink}">${esc(head)}${tail ? `<tspan fill="url(#${grad})" font-weight="500">${esc(tail)}</tspan>` : ''}</text>`;
  }).join('');
}

const PALETTE = {
  light: { ink: '#16191b', mute: '#5d686b', kick: '#167f76', bg1: '#f8fcff', bg2: '#ecf5f7', glow: 'rgba(166,245,232,.65)', glow2: 'rgba(233,217,166,.35)', card: 'rgba(255,255,255,.92)', cardBd: 'rgba(255,255,255,1)', chip: '#ffffff', chipBd: 'rgba(31,181,168,.28)', g1: '#1fb5a8', g2: '#5fe0d3', pill: '#1d2022', pillInk: '#ffffff' },
  dark: { ink: '#f3f4f2', mute: '#9ba5a4', kick: '#3fd6c8', bg1: '#000000', bg2: '#050706', glow: 'rgba(22,92,88,.55)', glow2: 'rgba(168,148,62,.42)', card: 'rgba(14,20,20,.82)', cardBd: 'rgba(255,255,255,.14)', chip: 'rgba(255,255,255,.08)', chipBd: 'rgba(255,255,255,.14)', g1: '#3fd6c8', g2: '#a6f5e8', pill: '#f3f4f2', pillInk: '#0a0a0a' },
} as const;

const defs = (p: (typeof PALETTE)[CardTheme]) =>
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0.1" stop-color="${p.g1}"/><stop offset="0.9" stop-color="${p.g2}"/></linearGradient>` +
  `<radialGradient id="glowA" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${p.glow}"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>` +
  `<radialGradient id="glowB" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${p.glow2}"/><stop offset="1" stop-color="${p.glow2}" stop-opacity="0"/></radialGradient>` +
  `<radialGradient id="tq" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="rgba(31,181,168,.35)"/><stop offset="1" stop-color="rgba(31,181,168,0)"/></radialGradient></defs>`;

async function roundedPhoto(buf: Buffer | null, w: number, h: number, r: number, theme: CardTheme): Promise<Buffer> {
  const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}" fill="#fff"/></svg>`);
  const base = buf
    ? sharp(buf).resize(w, h, { fit: 'cover', position: 'attention' })
    : sharp({ create: { width: w, height: h, channels: 4, background: theme === 'dark' ? '#12201f' : '#dff3f0' } });
  return base.composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

const logoFor = (width: number) => sharp(asset('logo.png')).resize({ width }).png().toBuffer();
const holoFor = (width: number) => sharp(asset('holo.png')).resize({ width }).png().toBuffer();

/* ── The three cards ───────────────────────────────────────────────────── */

export async function renderShareCard(kind: CardKind, theme: CardTheme, r: CardRecipe, L: CardLabels): Promise<Buffer> {
  ensureFonts();
  const p = PALETTE[theme];
  const img = await photo(r.image);
  const stats = [r.minutes ? [String(r.minutes), L.min] : null, r.kcal ? [String(r.kcal), L.kcal] : null, r.protein ? [`${r.protein} g`, L.protein.replace(/^g\s+/, '')] : null]
    .filter((x): x is string[] => !!x);

  if (kind === 'og') {
    const W = 1200, H = 630;
    const lines = wrap(r.title, 54, 500, 3);
    let chipX = 652;
    const chips = stats.map(([v, k]) => {
      const w = Math.round((v!.length * 11.5 + k!.length * 10.5) + 44);
      const s = `<rect x="${chipX}" y="512" width="${w}" height="50" rx="25" fill="${p.chip}" stroke="${p.chipBd}"/><text x="${chipX + 20}" y="544" font-family="Inter" font-size="20" fill="${p.ink}"><tspan font-weight="600">${esc(v!)}</tspan><tspan fill="${p.mute}"> ${esc(k!)}</tspan></text>`;
      chipX += w + 10; return s;
    }).join('');
    const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" xml:space="preserve">${defs(p)}
      <rect width="${W}" height="${H}" fill="${p.bg1}"/><rect width="${W}" height="${H}" fill="${p.bg2}" opacity=".6"/>
      <circle cx="1150" cy="0" r="520" fill="url(#${theme === 'dark' ? 'glowB' : 'glowA'})"/><circle cx="0" cy="630" r="420" fill="url(#${theme === 'dark' ? 'glowA' : 'glowB'})"/>
      <circle cx="320" cy="320" r="330" fill="url(#tq)"/>
      <line x1="652" y1="214" x2="686" y2="214" stroke="${p.g1}"/><text x="698" y="219" font-family="Inter" font-weight="600" font-size="14" letter-spacing="5" fill="${p.kick}">${esc(L.eyebrow.toUpperCase())}</text>
      ${titleSvg(lines, 650, 290, 54, 60, p.ink, 'g')}${chips}</svg>`;
    return sharp(Buffer.from(svg)).composite([
      { input: await roundedPhoto(img, 564, 558, 34, theme), left: 36, top: 36 },
      { input: await logoFor(150), left: 644, top: 76 },
    ]).png().toBuffer();
  }

  if (kind === 'post') {
    const W = 1080, H = 1350;
    const lines = wrap(r.title, 76, 900, 3);
    const ty = lines.length > 2 ? 966 : 1000;
    const per = r.kcal ? `<g><rect x="60" y="760" width="430" height="104" rx="32" fill="${p.card}" stroke="${p.cardBd}"/><rect x="80" y="780" width="64" height="64" rx="20" fill="${theme === 'dark' ? 'rgba(63,214,200,.18)' : '#e6f6f3'}"/><circle cx="112" cy="812" r="13" fill="none" stroke="${p.g1}" stroke-width="2.5"/><circle cx="112" cy="812" r="5" fill="${p.g1}"/><text x="164" y="800" font-family="Inter" font-weight="600" font-size="14" letter-spacing="4" fill="${p.kick}">${esc(L.per.toUpperCase())}</text><text x="164" y="844" font-family="Inter" font-weight="600" font-size="40" letter-spacing="-1.2" fill="${p.ink}">${r.kcal}<tspan font-size="20" font-weight="500" fill="${p.mute}"> ${esc(L.kcal)}${r.protein ? ` · ${r.protein} ${esc(L.protein)}` : ''}</tspan></text></g>` : '';
    const time = r.minutes ? `<g><rect x="842" y="232" width="150" height="104" rx="30" fill="${p.card}" stroke="${p.cardBd}"/><text x="917" y="268" text-anchor="middle" font-family="Inter" font-weight="600" font-size="14" letter-spacing="4" fill="${p.kick}">${esc(L.time.toUpperCase())}</text><text x="917" y="314" text-anchor="middle" font-family="Inter" font-weight="600" font-size="40" fill="${p.ink}">${r.minutes}<tspan font-size="20" font-weight="500" fill="${p.mute}"> ${esc(L.min)}</tspan></text></g>` : '';
    const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" xml:space="preserve">${defs(p)}
      <rect width="${W}" height="${H}" fill="${p.bg1}"/><rect width="${W}" height="${H}" fill="${p.bg2}" opacity=".6"/>
      <circle cx="1000" cy="0" r="760" fill="url(#${theme === 'dark' ? 'glowB' : 'glowA'})"/><circle cx="0" cy="1350" r="640" fill="url(#${theme === 'dark' ? 'glowA' : 'glowB'})"/>
      <circle cx="540" cy="550" r="520" fill="url(#tq)"/><circle cx="540" cy="550" r="490" fill="none" stroke="${p.g1}" stroke-opacity=".18" stroke-width="1.5"/>
      <line x1="840" y1="114" x2="884" y2="114" stroke="${p.g1}"/><text x="990" y="121" text-anchor="end" font-family="Inter" font-weight="600" font-size="20" letter-spacing="7" fill="${p.kick}">${esc(L.eyebrow.split('·')[0]!.trim().toUpperCase())}</text>
      ${titleSvg(lines, 88, ty, 76, 80, p.ink, 'g')}
      <text x="90" y="1210" font-family="Inter" font-size="24" fill="${p.mute}">${esc(L.foot)}</text>
      <rect x="760" y="1176" width="232" height="54" rx="27" fill="${p.pill}"/><text x="876" y="1211" text-anchor="middle" font-family="Inter" font-weight="500" font-size="22" fill="${p.pillInk}">holofridge.com</text></svg>`;
    const overlay = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" xml:space="preserve">${per}${time}</svg>`;
    return sharp(Buffer.from(svg)).composite([
      { input: await roundedPhoto(img, 900, 720, 56, theme), left: 90, top: 190 },
      { input: Buffer.from(overlay), left: 0, top: 0 },
      { input: await logoFor(170), left: 72, top: 72 },
    ]).png().toBuffer();
  }

  // story
  const W = 1080, H = 1920;
  const lines = wrap(r.title, 104, 900, 3);
  const top = 980;
  const statSvg = stats.map(([v, k], i) => `<g transform="translate(${84 + i * 310},${top + lines.length * 104 + 60})">${i ? `<line x1="-36" y1="0" x2="-36" y2="90" stroke="${p.ink}" stroke-opacity=".18" stroke-width="1.5"/>` : ''}<text y="56" font-family="Inter" font-weight="600" font-size="64" letter-spacing="-2" fill="${p.ink}">${esc(v!)}</text><text y="92" font-family="Inter" font-size="20" letter-spacing="5" fill="${p.mute}">${esc(k!.toUpperCase())}</text></g>`).join('');
  const fade = theme === 'dark'
    ? `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".14" stop-color="#000" stop-opacity="0"/><stop offset=".3" stop-color="#000" stop-opacity="0"/><stop offset=".46" stop-color="#000" stop-opacity=".9"/><stop offset=".56" stop-color="#000" stop-opacity="1"/></linearGradient>`
    : `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8fcff" stop-opacity=".4"/><stop offset=".14" stop-color="#f8fcff" stop-opacity="0"/><stop offset=".3" stop-color="#f3f8fa" stop-opacity="0"/><stop offset=".46" stop-color="#f3f8fa" stop-opacity=".92"/><stop offset=".55" stop-color="#f3f8fa" stop-opacity="1"/></linearGradient>`;
  const tapLines = wrap(L.tap, 30, 640, 1);
  const subLines = wrap(L.tapSub, 22, 640, 2);
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" xml:space="preserve">${defs(p)}<defs>${fade}</defs>
    <rect width="${W}" height="${H}" fill="url(#fade)"/>
    <circle cx="200" cy="1800" r="620" fill="url(#glowA)"/><circle cx="1000" cy="1300" r="420" fill="url(#glowB)"/>
    <line x1="84" y1="${top - 52}" x2="132" y2="${top - 52}" stroke="${p.g1}" stroke-width="1.5"/><text x="150" y="${top - 44}" font-family="Inter" font-weight="600" font-size="22" letter-spacing="8" fill="${p.kick}">${esc(L.tonight.toUpperCase())}</text>
    ${titleSvg(lines, 80, top + 60, 104, 104, p.ink, 'g')}${statSvg}
    <rect x="84" y="1620" width="912" height="160" rx="48" fill="${p.card}" stroke="${p.cardBd}"/>
    <text x="270" y="1690" font-family="Inter" font-weight="600" font-size="30" fill="${p.ink}">${esc(tapLines[0] ?? '')}</text>
    ${subLines.map((s, i) => `<text x="270" y="${1728 + i * 28}" font-family="Inter" font-size="22" fill="${p.mute}">${esc(s)}</text>`).join('')}
    <text x="540" y="1860" text-anchor="middle" font-family="Inter" font-size="20" letter-spacing="7" fill="${p.mute}">${esc(L.band.replace(/[.]$/, '').toUpperCase())}</text>
    <rect x="72" y="140" width="220" height="80" rx="40" fill="${p.card}" stroke="${p.cardBd}"/></svg>`;
  const bg = sharp({ create: { width: W, height: H, channels: 4, background: theme === 'dark' ? '#000000' : '#f3f8fa' } });
  const ph = img ? await sharp(img).resize(W, 1280, { fit: 'cover', position: 'attention' }).png().toBuffer() : null;
  return bg.composite([
    ...(ph ? [{ input: ph, left: 0, top: 0 }] : []),
    { input: Buffer.from(svg), left: 0, top: 0 },
    { input: await logoFor(180), left: 92, top: 143 },
    { input: await holoFor(130), left: 116, top: 1626 },
  ]).png().toBuffer();
}
