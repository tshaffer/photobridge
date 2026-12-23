// Masks by brightness or color, polygon masks, and curves that match a shaded area to a sunlit one (for hard cast shadows).
// Everything is measured on the picture WITHOUT adjustment layers, so a shadow mask stays the same after the shadow has been lifted.
import sharp from 'sharp';

export interface Base { W: number; H: number; px: Uint16Array; profile: string } // three channels, in the document's own color values, 0 to 65535
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export type Range =
  | { by: 'brightness'; from: number; to: number; softness: number }
  | { by: 'auto'; keep: 'darker' | 'lighter'; softness: number }
  | { by: 'color'; sample: Rect; tolerance: number; ignoreBrightness: boolean; softness: number };
export interface RangeResult { mask: Float32Array; split: number | null; levels: number[]; from?: number; to?: number }

export async function readBase(file: string, profile: string): Promise<Base> {
  const meta = await sharp(file).metadata(), deep = meta.depth === 'ushort';
  const { data, info } = await sharp(file, { ignoreIcc: true }).removeAlpha().toColourspace(deep ? 'rgb16' : 'srgb').raw({ depth: deep ? 'ushort' : 'uchar' }).toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`the picture has ${info.channels} channels, not 3`);
  const px = deep ? new Uint16Array(data.buffer, data.byteOffset, data.length / 2) : Uint16Array.from(data, (v) => v * 257);
  return { W: info.width, H: info.height, px, profile };
}
/** One grey channel of a black-and-white export, 0 to 1. */
export async function readMask(file: string): Promise<Float32Array> {
  const { data, info } = await sharp(file, { ignoreIcc: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Float32Array(info.width * info.height); for (let i = 0; i < out.length; i++) out[i] = data[i * info.channels]! / 255; return out;
}
export const luma = (b: Base, i: number) => (0.2126 * b.px[i * 3]! + 0.7152 * b.px[i * 3 + 1]! + 0.0722 * b.px[i * 3 + 2]!) / 65535;

/** Encoded value (0 to 1) to light and back, for the profiles PhotoBridge's documents use. */
export function transfer(profile: string): { dec: (v: number) => number; enc: (v: number) => number } {
  const g = /prophoto/i.test(profile) ? 1.8 : /adobe rgb/i.test(profile) ? 2.19921875 : 0;
  if (g) return { dec: (v) => v ** g, enc: (v) => v ** (1 / g) };
  return { dec: (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), enc: (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) };
}
/** Perceptual color (OKLab, scaled to 0–100) near enough for telling colors apart in any RGB profile. */
function lab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s), 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s), 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)];
}
const step = (t: number) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };
export function median(v: number[]): number { if (!v.length) return NaN; const s = Float64Array.from(v).sort(); return s[s.length >> 1]!; }

/** The brightness (0–100) that best separates the darker from the lighter part (Otsu's method). */
export function split(hist: Float64Array): number {
  const n = hist.length; let tot = 0, sum = 0; for (let i = 0; i < n; i++) { tot += hist[i]!; sum += i * hist[i]!; }
  let w = 0, s = 0, best = -1, lo = 0, hi = 0;
  for (let i = 0; i < n - 1; i++) { w += hist[i]!; s += i * hist[i]!; if (!w || w === tot) continue; const d = s / w - (sum - s) / (tot - w), v = w * (tot - w) * d * d; if (v > best * (1 + 1e-12)) { best = v; lo = hi = i; } else if (v >= best * (1 - 1e-12)) hi = i; }
  return (100 * ((lo + hi) / 2 + 1)) / n;
}

/** Removes patches smaller than `min` pixels and fills holes smaller than that. */
export function clean(m: Float32Array, within: Float32Array | null, W: number, H: number, min: number): void {
  if (min < 2) return;
  const N = W * H, seen = new Uint8Array(N), stack = new Int32Array(N), on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = m[i]! > 0.5 ? 1 : 0;
  for (const v of [1, 0]) { // patches first, then holes; a small separate piece of `within` with nothing selected beside it is not a hole
    seen.fill(0);
    for (let s = 0; s < N; s++) {
      if (seen[s] || on[s] !== v || (within && within[s]! <= 0)) continue;
      let top = 0, n = 0, beside = false; stack[top++] = s; seen[s] = 1; const small: number[] = [];
      while (top) { const i = stack[--top]!; n++; if (n <= min) small.push(i); const x = i % W;
        for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && !(within && within[j]! <= 0)) { if (on[j] !== v) beside = true; else if (!seen[j]) { seen[j] = 1; stack[top++] = j; } } }
      if (n < min && (v || beside)) for (const i of small) { m[i] = v ? 0 : 1; on[i] = v ? 0 : 1; }
    }
  }
  // The faint rim of a dropped patch goes with it, and the rim of a filled hole is filled: a partly selected pixel stays only where it leads to a kept edge.
  for (const v of [1, 0]) {
    const val = (i: number) => (v ? m[i]! : 1 - m[i]!); let top = 0; seen.fill(0);
    for (let i = 0; i < N; i++) if (val(i) > 0.5 && !(within && within[i]! <= 0)) { seen[i] = 1; stack[top++] = i; }
    if (!top && !v) break;
    while (top) { const i = stack[--top]!, x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && !seen[j] && val(j) > 0 && !(within && within[j]! <= 0)) { seen[j] = 1; stack[top++] = j; } }
    for (let i = 0; i < N; i++) if (!seen[i] && !(within && within[i]! <= 0) && val(i) > 0) m[i] = v ? 0 : 1;
  }
}

export async function rangeMask(b: Base, r: Range, within: Float32Array | null, smoothPx: number, minArea: number): Promise<RangeResult> {
  const { W, H } = b, N = W * H; let px = b.px;
  if (smoothPx > 0) { // measured on a slightly smoothed copy, so that weave, grain and pores don't break the mask up
    const { data } = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).toColourspace('rgb16').blur(Math.max(0.3, smoothPx)).raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
    px = new Uint16Array(data.buffer, data.byteOffset, data.length / 2);
  }
  const s: Base = { ...b, px }, L = new Float32Array(N), hist = new Float64Array(400);
  for (let i = 0; i < N; i++) { L[i] = 100 * luma(s, i); const w = within ? within[i]! : 1; if (w > 0.5) hist[Math.min(399, Math.floor(L[i]! * 4))]!++; }
  const total = hist.reduce((a, v) => a + v, 0); if (!total) throw new Error('there is nothing to measure there');
  const levels = [5, 25, 50, 75, 95].map((p) => { let a = 0; for (let i = 0; i < 400; i++) { a += hist[i]!; if (a >= (total * p) / 100) return (i + 0.5) / 4; } return 100; });
  const mask = new Float32Array(N), half = Math.max(0.05, r.softness / 2); let cut: number | null = null, from: number | undefined, to: number | undefined;
  if (r.by === 'color') {
    const t = transfer(b.profile), lut = new Float32Array(4096); for (let i = 0; i < 4096; i++) lut[i] = t.dec(i / 4095);
    const at = (i: number) => lab(lut[px[i * 3]! >> 4]!, lut[px[i * 3 + 1]! >> 4]!, lut[px[i * 3 + 2]! >> 4]!);
    const v: number[][] = [[], [], []]; for (let y = r.sample.y0; y < r.sample.y1; y++) for (let x = r.sample.x0; x < r.sample.x1; x++) { const c = at(y * W + x); for (let k = 0; k < 3; k++) v[k]!.push(c[k]!); }
    const c0 = v.map(median) as [number, number, number], f = r.ignoreBrightness ? 0 : 0.5;
    for (let i = 0; i < N; i++) { if (within && within[i]! <= 0) continue; const c = at(i); mask[i] = 1 - step((Math.hypot(f * (c[0] - c0[0]), c[1] - c0[1], c[2] - c0[2]) - r.tolerance + half) / (2 * half)); }
  } else {
    if (r.by === 'auto') { cut = split(hist); from = r.keep === 'darker' ? 0 : cut; to = r.keep === 'darker' ? cut : 100; } else { from = r.from; to = r.to; }
    for (let i = 0; i < N; i++) mask[i] = (from! <= 0 ? 1 : step((L[i]! - from! + half) / (2 * half))) * (to! >= 100 ? 1 : 1 - step((L[i]! - to! + half) / (2 * half)));
  }
  if (within) for (let i = 0; i < N; i++) if (within[i]! <= 0) mask[i] = 0;
  clean(mask, within, W, H, minArea);
  if (within) for (let i = 0; i < N; i++) mask[i]! *= within[i]!;
  return { mask, split: cut, levels, from, to };
}

export interface Polygon { points: Array<{ x: number; y: number }>; subtract: boolean }
/** Polygons drawn in order (smooth edges), 0 to 1. Points are percentages of the image. */
export async function polygonMask(polys: Polygon[], W: number, H: number): Promise<Float32Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/>${polys.map((p) => `<polygon points="${p.points.map((q) => `${((q.x * W) / 100).toFixed(2)},${((q.y * H) / 100).toFixed(2)}`).join(' ')}" fill="${p.subtract ? '#000' : '#fff'}"/>`).join('')}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg), { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error('the polygon could not be drawn at the size of the picture');
  const out = new Float32Array(W * H); for (let i = 0; i < out.length; i++) out[i] = data[i * info.channels]! / 255; return out;
}
export async function writeMask(m: Float32Array, W: number, H: number, file: string): Promise<void> {
  const b = new Uint16Array(m.length); for (let i = 0; i < m.length; i++) b[i] = Math.round(65535 * Math.max(0, Math.min(1, m[i]!)));
  await sharp(b, { raw: { width: W, height: H, channels: 1 } }).toColourspace('grey16').tiff({ compression: 'none' }).toFile(file);
}

/** Median color of the pixels where every given mask is at least 0.9, inside the rectangle. */
export function typical(b: Base, masks: Array<Float32Array | null>, rect: Rect | null): { rgb: [number, number, number]; n: number } {
  const R = rect ?? { x0: 0, y0: 0, x1: b.W, y1: b.H }, hist = [0, 1, 2].map(() => new Uint32Array(65536)); let n = 0;
  for (let y = R.y0; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) { const i = y * b.W + x; if (masks.some((m) => m && m[i]! < 0.9)) continue; n++; for (let k = 0; k < 3; k++) hist[k]![b.px[i * 3 + k]!]!++; }
  const mid = (h: Uint32Array) => { let a = 0; for (let v = 0; v < 65536; v++) { a += h[v]!; if (a * 2 >= n) return v / 65535; } return 1; };
  return { rgb: hist.map(mid) as [number, number, number], n };
}
/** One curve per channel that takes `from` towards `to`: light is multiplied, as the missing sunlight would, so texture is kept.
 *  Highlights are eased off instead of clipped. brightness and color: 0 to 1, how far to go. */
export function matchCurves(from: number[], to: number[], profile: string, brightness: number, color: number): { curves: Array<Array<[number, number]>>; gains: number[]; stops: number; at: (k: number, v: number) => number } {
  const t = transfer(profile), a = from.map(t.dec), z = to.map(t.dec), Y = (v: number[]) => 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!, gl = Y(z) / Math.max(1e-5, Y(a));
  const gains = a.map((v, k) => gl ** brightness * (z[k]! / Math.max(1e-5, v) / gl) ** color);
  const at = (k: number, v: number) => { const y = t.dec(v) * gains[k]!, knee = Math.min(0.97, Math.max(0.75, a[k]! * gains[k]! + 0.02)); return Math.min(1, t.enc(y <= knee ? y : knee + (1 - knee) * (1 - Math.exp(-(y - knee) / (1 - knee))))); };
  const curves = gains.map((_, k) => [0, 8, 20, 36, 56, 80, 104, 128, 152, 176, 200, 224, 242, 255].map((x) => [x, Math.round(at(k, x / 255) * 25500) / 100] as [number, number]));
  return { curves, gains, stops: Math.log2(gl) * brightness, at };
}

/** A shadow's edge is a band of half-light. Lifting it like the full shade leaves a bright or red line, so there the strength is worked out per
 *  pixel: the tone runs evenly from the lifted shade to the sunlit side. Away from the edge the mask is unchanged; nothing outside `within` is touched
 *  (without it, nothing outside the mask itself). */
export async function evenEdge(b: Base, m: Float32Array, within: Float32Array | null, c: ReturnType<typeof matchCurves>, from: number[], to: number[], edgePx: number): Promise<Float32Array> {
  const { W, H } = b, N = W * H, Y = (r: number, g: number, l: number) => 0.2126 * r + 0.7152 * g + 0.0722 * l;
  const S = Y(from[0]!, from[1]!, from[2]!), L = Y(to[0]!, to[1]!, to[2]!), A = Y(c.at(0, from[0]!), c.at(1, from[1]!), c.at(2, from[2]!)), out = new Float32Array(m);
  if (edgePx <= 0 || L - S < 0.02) return out; // only for a shade that is being lifted towards a lighter area
  const soft = async (px: Uint16Array, channels: 1 | 3, s: number) => { const d = await sharp(px, { raw: { width: W, height: H, channels } }).toColourspace(channels === 1 ? 'grey16' : 'rgb16').blur(s).raw({ depth: 'ushort' }).toBuffer(); return new Uint16Array(d.buffer, d.byteOffset, d.length / 2); };
  const u = new Uint16Array(N); for (let i = 0; i < N; i++) u[i] = Math.round(65535 * m[i]!);
  const z = await soft(u, 1, edgePx / 2), q = await soft(b.px, 3, 1.5), lut = [0, 1, 2].map((k) => Float32Array.from({ length: 4096 }, (_, i) => c.at(k, i / 4095)));
  for (let i = 0; i < N; i++) {
    const lim = within ? within[i]! : m[i]! > 0.02 ? 1 : 0, e = z[i]! / 65535, k = Math.min(1, 4 * Math.min(e, 1 - e)); if (lim <= 0) { out[i] = 0; continue; } if (k <= 0.02) continue;
    const r = q[i * 3]!, g = q[i * 3 + 1]!, l = q[i * 3 + 2]!, y = Y(r, g, l) / 65535, lifted = Y(lut[0]![r >> 4]!, lut[1]![g >> 4]!, lut[2]![l >> 4]!);
    if (y <= S) { out[i] = m[i]!; continue; } // as dark as the shade: lettering and straps keep what the mask says
    const want = A + (L - A) * Math.min(1, (y - S) / (L - S)); out[i] = Math.min(lim, (1 - k) * m[i]! + k * Math.max(0, Math.min(1, (want - y) / Math.max(0.01, lifted - y))));
  }
  return out;
}
