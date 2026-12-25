// NEF photos: the JPEG Tedography has had for the photo, which the finished edit will replace. In the pilot (25 December 2026) all six edits
// came out darker than it, because ChatGPT never saw it. It is shown to ChatGPT at the start, and every whole preview is measured against it.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/** The JPEG beside the library's NEF (Tedography copies an attached NEF next to its photo): the same name, or else the one JPEG
 *  with the same picture number and capture time. Null when there is none, as for a NEF imported by itself. */
export function findReference(nef: string): string | null {
  const dir = path.dirname(nef), stem = path.basename(nef, path.extname(nef)).replace(/-[0-9a-f]{8}$/, '').toLowerCase();
  const jpegs = readdirSync(dir).filter((n) => /\.jpe?g$/i.test(n) && !n.startsWith('.'));
  const same = jpegs.filter((n) => path.parse(n).name.toLowerCase() === stem);
  if (same.length === 1) return path.join(dir, same[0]!);
  const number = stem.match(/(\d{4,})(?!.*\d)/)?.[1]; if (!number) return null;
  const near = jpegs.filter((n) => new RegExp(`(^|\\D)${number}(\\D|$)`).test(path.parse(n).name)).map((n) => path.join(dir, n)); if (!near.length) return null;
  const taken = (f: string) => { try { return execFileSync('/usr/local/bin/exiftool', ['-s3', '-DateTimeOriginal', f], { encoding: 'utf-8' }).trim(); } catch { return ''; } };
  const at = taken(nef), match = at ? near.filter((f) => taken(f) === at) : [];
  return match.length === 1 ? match[0]! : null;
}

/** Upright, sRGB, reduced for ChatGPT. */
export const referenceImage = (file: string) => sharp(file).rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();

interface Gray { w: number; h: number; d: Float64Array }
const gray = async (src: Buffer, long: number): Promise<Gray> => { const { data, info } = await sharp(src).resize({ width: long, height: long, fit: 'inside' }).greyscale().raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, d: Float64Array.from(data) }; };
/** How well b, placed at x, y on a, matches it where they overlap (correlation, so brightness and contrast don't matter). */
function match(a: Gray, b: Gray, x: number, y: number): number {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(a.w, x + b.w), y1 = Math.min(a.h, y + b.h), n = (x1 - x0) * (y1 - y0);
  if (x1 <= x0 || y1 <= y0 || n < 0.45 * Math.min(a.w * a.h, b.w * b.h)) return -1;
  let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = a.d[j * a.w + i]!, q = b.d[(j - y) * b.w + i - x]!; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  const va = aa - sa * sa / n, vb = bb - sb * sb / n; return va > 0 && vb > 0 ? (ab - sa * sb / n) / Math.sqrt(va * vb) : -1;
}
async function search(ref: Buffer, cur: Buffer, long: number, scales: number[], at: null | { x: number; y: number; r: number }) {
  const a = await gray(ref, long); let best = { score: -1, scale: 1, x: 0, y: 0, a, b: a };
  for (const scale of scales) { const b = await gray(cur, Math.round(long * scale));
    const xs = at ? [Math.round(at.x) - at.r, Math.round(at.x) + at.r] : [-b.w, a.w], ys = at ? [Math.round(at.y) - at.r, Math.round(at.y) + at.r] : [-b.h, a.h];
    for (let y = ys[0]!; y <= ys[1]!; y++) for (let x = xs[0]!; x <= xs[1]!; x++) { const score = match(a, b, x, y); if (score > best.score) best = { score, scale, x, y, a, b }; } }
  return best;
}

export interface Against { score: number; lightness: number; greenRed: number; blueYellow: number }
/** The current picture against the reference, over the area both show, in Lab units (edit minus JPEG). Null if they can't be lined up. */
export async function against(ref: Buffer, cur: Buffer): Promise<Against | null> {
  const coarse = await search(ref, cur, 48, Array.from({ length: 29 }, (_, i) => 0.45 * 1.06 ** i), null); if (coarse.score < 0.5) return null;
  const k = 160 / 48, fine = await search(ref, cur, 160, Array.from({ length: 9 }, (_, i) => coarse.scale * (1 + (i - 4) * 0.015)), { x: coarse.x * k, y: coarse.y * k, r: 5 }); if (fine.score < 0.85) return null;
  const lab = async (b: Buffer, g: Gray, left: number, top: number, w: number, h: number) => {
    const { data, info } = await sharp(await sharp(b).resize(g.w, g.h, { fit: 'fill' }).png().toBuffer()).extract({ left, top, width: w, height: h }).toColourspace('lab').raw({ depth: 'float' }).toBuffer({ resolveWithObject: true });
    const v = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), s = [0, 0, 0]; for (let i = 0; i < v.length; i += info.channels) for (const c of [0, 1, 2]) s[c]! += v[i + c]!; return s.map((q) => q / (v.length / info.channels)); };
  const { a, b, x, y } = fine, x0 = Math.max(0, x), y0 = Math.max(0, y), w = Math.min(a.w, x + b.w) - x0, h = Math.min(a.h, y + b.h) - y0;
  const r = await lab(ref, a, x0, y0, w, h), c = await lab(cur, b, x0 - x, y0 - y, w, h);
  return { score: fine.score, lightness: c[0]! - r[0]!, greenRed: c[1]! - r[1]!, blueYellow: c[2]! - r[2]! };
}

/** Clearly darker, in Lab lightness (0 to 100) averaged over the shared area. */
export const DARKER = -2.5;
export function describeAgainst(m: Against | null): string {
  if (!m) return 'Against the library JPEG: the two could not be lined up for measuring; compare them by eye.';
  const n = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`, tint = [Math.abs(m.greenRed) >= 2 ? (m.greenRed > 0 ? 'redder' : 'greener') : '', Math.abs(m.blueYellow) >= 2 ? (m.blueYellow > 0 ? 'yellower' : 'bluer') : ''].filter(Boolean);
  const dark = m.lightness <= DARKER;
  return `${dark ? 'WARNING, CLEARLY DARKER than the library JPEG' : 'Against the library JPEG'}, over the area both show: lightness ${n(m.lightness)} (of 100)${tint.length ? `; color ${tint.join(' and ')}` : '; color about the same'}.${dark ? ' Brighten it, above all faces and main subjects, unless the JPEG is too bright; if you keep it darker, tell Ted that it is darker and why.' : ''}`;
}
