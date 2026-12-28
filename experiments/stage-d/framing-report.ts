// Framing report: what the delivered picture keeps of the original, recorded by PhotoBridge itself in every delivery.
// Camera Raw stage: from the sidecar (exact). Photoshop stage: by locating the final image inside the Camera Raw result
// that Photoshop editing started from (before/photoshop-start.tif), since Photoshop's history does not record crop bounds.
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { displayedSize, framing, type Crop } from './sidecar.ts';

export interface FramingReport {
  original: { width: number; height: number; note: string };
  start: { width: number; height: number; note: string } | null; // slides: SlideScan's framing, which Tedography showed
  cameraRaw: { width: number; height: number; changed: boolean; edges_pct?: Record<'left' | 'top' | 'right' | 'bottom', number>; edges_px?: Record<'left' | 'top' | 'right' | 'bottom', number>; rotation?: string; straighten_degrees?: number; area_kept_pct?: number };
  photoshop: { changed: boolean; width: number; height: number; bounds_px?: { left: number; top: number; right: number; bottom: number }; area_kept_pct?: number; note?: string } | null;
  final: { width: number; height: number; area_kept_of_start_pct: number; area_kept_of_original_pct: number };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const full = (c: Crop): Crop => ({ orientation: c.orientation, left: 0, top: 0, right: 1, bottom: 1, angle: 0 });
const size = (c: Crop) => { const d = displayedSize(c); return { width: Math.round(d.width), height: Math.round(d.height) }; };
const ROT: Record<string, string> = { '1>6': 'a quarter turn clockwise', '1>8': 'a quarter turn counter-clockwise', '1>3': 'a half turn' };

/** Where `small` lies inside `big` (same scale), by grey-level matching: coarse search, then refinement. Null if it doesn't fit or no position matches well. */
export async function locate(big: string, small: string): Promise<{ left: number; top: number; meanDiff: number } | null> {
  const mb = await sharp(big).metadata(), ms = await sharp(small).metadata();
  const BW = mb.width!, BH = mb.height!, SW = ms.width!, SH = ms.height!;
  if (SW > BW || SH > BH) return null;
  const grey = async (f: string, w: number, h: number, k: number) => (await sharp(f).removeAlpha().toColourspace('b-w').resize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)), { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }));
  const search = async (k: number, around: { x: number; y: number } | null, radius: number) => {
    const b = await grey(big, BW, BH, k), s = await grey(small, SW, SH, k);
    const bw = b.info.width, bh = b.info.height, sw = s.info.width, sh = s.info.height, step = Math.max(1, Math.floor(Math.min(sw, sh) / 120));
    let best = { x: 0, y: 0, d: Infinity };
    const x0 = around ? Math.max(0, around.x - radius) : 0, x1 = around ? Math.min(bw - sw, around.x + radius) : bw - sw;
    const y0 = around ? Math.max(0, around.y - radius) : 0, y1 = around ? Math.min(bh - sh, around.y + radius) : bh - sh;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let sum = 0, n = 0;
      for (let j = 0; j < sh; j += step) { const bo = (y + j) * bw + x, so = j * sw; for (let i = 0; i < sw; i += step) { sum += Math.abs(b.data[bo + i]! - s.data[so + i]!); n++; } if (sum / n > best.d * 1.5 && n > 200) break; }
      if (sum / n < best.d) best = { x, y, d: sum / n };
    }
    return best;
  };
  const K1 = Math.max(1, Math.ceil(Math.max(BW, BH) / 240)), K2 = Math.max(1, Math.ceil(Math.max(BW, BH) / 1200));
  const c = await search(K1, null, 0);
  const f = await search(K2, { x: Math.round(c.x * K1 / K2), y: Math.round(c.y * K1 / K2) }, Math.ceil(K1 / K2) + 2);
  if (f.d > 20) return null; // nothing matches: the Photoshop work changed more than the framing
  const e = K2 > 1 ? await search(1, { x: f.x * K2, y: f.y * K2 }, K2 + 1) : f; // full resolution, to the pixel
  return { left: e.x, top: e.y, meanDiff: r1(e.d) };
}

export async function framingReport(o: { kind: 'slide' | 'photo'; startCrop: Crop; currentCrop: Crop; photoshopStart: string | null; finalJpg: string }): Promise<FramingReport> {
  const orig = size(full(o.startCrop)), start = size(o.startCrop), cur = size(o.currentCrop);
  const fm = await sharp(o.finalJpg).metadata(), fin = { width: fm.width!, height: fm.height! };
  const ch = framing(o.startCrop, o.currentCrop);
  const cameraRaw: FramingReport['cameraRaw'] = { ...cur, changed: !!ch };
  if (ch) {
    const xs = ch.corners.map((p) => p.x), ys = ch.corners.map((p) => p.y);
    cameraRaw.edges_pct = { left: r1(Math.min(...xs) * 100), top: r1(Math.min(...ys) * 100), right: r1((1 - Math.max(...xs)) * 100), bottom: r1((1 - Math.max(...ys)) * 100) };
    const e = cameraRaw.edges_pct;
    cameraRaw.edges_px = { left: Math.round(e.left / 100 * start.width), top: Math.round(e.top / 100 * start.height), right: Math.round(e.right / 100 * start.width), bottom: Math.round(e.bottom / 100 * start.height) };
    cameraRaw.area_kept_pct = r1(ch.share * 100);
    const da = o.currentCrop.angle - o.startCrop.angle;
    if (Math.abs(da) >= 1e-3) cameraRaw.straighten_degrees = Math.round(da * 1000) / 1000;
    if (o.currentCrop.orientation !== o.startCrop.orientation) cameraRaw.rotation = ROT[`${o.startCrop.orientation}>${o.currentCrop.orientation}`] ?? `orientation ${o.startCrop.orientation} → ${o.currentCrop.orientation}`;
  }
  let photoshop: FramingReport['photoshop'] = null;
  if (o.photoshopStart && existsSync(o.photoshopStart)) {
    const pm = await sharp(o.photoshopStart).metadata(), pw = pm.width!, ph = pm.height!;
    if (pw === fin.width && ph === fin.height) photoshop = { changed: false, width: pw, height: ph };
    else {
      const at = await locate(o.photoshopStart, o.finalJpg);
      photoshop = at
        ? { changed: true, width: fin.width, height: fin.height, area_kept_pct: r1(fin.width * fin.height / (pw * ph) * 100),
            bounds_px: { left: at.left, top: at.top, right: at.left + fin.width, bottom: at.top + fin.height },
            note: `cropped in Photoshop from ${pw} × ${ph}; bounds found by matching the final image within the Camera Raw result, at full resolution` }
        : { changed: true, width: fin.width, height: fin.height, note: `the size changed in Photoshop from ${pw} × ${ph}, but not by a simple crop that could be located (resized, or rotated)` };
    }
  }
  const camShare = (cameraRaw.area_kept_pct ?? 100) / 100, psShare = (photoshop?.area_kept_pct ?? 100) / 100;
  const startArea = start.width * start.height, origArea = orig.width * orig.height;
  return {
    original: { ...orig, note: o.kind === 'slide' ? 'the whole scan, upright' : 'the whole photo, upright' },
    start: o.kind === 'slide' ? { ...start, note: "SlideScan's framing, which Tedography displayed" } : null,
    cameraRaw, photoshop,
    final: { ...fin, area_kept_of_start_pct: r1(camShare * psShare * 100), area_kept_of_original_pct: r1(camShare * psShare * startArea / origArea * 100) },
  };
}

/** A revision measures its Photoshop stage from the delivered version. If that was itself cropped in Photoshop, the crop is still in the picture. */
export function sinceDelivered(was: FramingReport, now: FramingReport): FramingReport {
  if (!was.photoshop?.changed) return now;
  const kept = now.photoshop?.changed ? now.photoshop.area_kept_pct : 100, of = (v: number) => r1(v * (kept ?? 100) / 100);
  return { ...now, photoshop: now.photoshop?.changed ? { ...now.photoshop, note: `${now.photoshop.note ?? 'changed in this revision'}; the delivered version had already been cropped in Photoshop, and both are counted in the final framing` } : was.photoshop,
    final: { ...now.final, area_kept_of_start_pct: of(was.final.area_kept_of_start_pct), area_kept_of_original_pct: of(was.final.area_kept_of_original_pct) } };
}

/** One paragraph for ChatGPT and Ted. */
export function describeFraming(f: FramingReport): string {
  const sz = (x: { width: number; height: number }) => `${x.width} × ${x.height}`;
  const lines = [`Framing: original ${sz(f.original)} (${f.original.note})${f.start ? `; starting framing ${sz(f.start)} (${f.start.note})` : ''}.`];
  const c = f.cameraRaw;
  lines.push(c.changed
    ? `Camera Raw: ${sz(c)}; trimmed left ${c.edges_pct!.left}% (${c.edges_px!.left} px), top ${c.edges_pct!.top}% (${c.edges_px!.top} px), right ${c.edges_pct!.right}% (${c.edges_px!.right} px), bottom ${c.edges_pct!.bottom}% (${c.edges_px!.bottom} px)${c.rotation ? `; rotated ${c.rotation}` : ''}${c.straighten_degrees !== undefined ? `; straightened ${c.straighten_degrees}°` : ''}; ${c.area_kept_pct}% of the area kept.`
    : 'Camera Raw: no crop, rotation or straightening.');
  const p = f.photoshop;
  if (p) lines.push(!p.changed ? 'Photoshop: no crop.' : p.bounds_px ? `Photoshop: cropped to ${sz(p)}, bounds [${p.bounds_px.left}, ${p.bounds_px.top}, ${p.bounds_px.right}, ${p.bounds_px.bottom}] px; ${p.area_kept_pct}% kept (${p.note}).` : `Photoshop: ${p.note}.`);
  lines.push(`Final: ${sz(f.final)}, ${f.final.area_kept_of_original_pct}% of the original's area${f.start ? ` (${f.final.area_kept_of_start_pct}% of the starting framing)` : ''}.`);
  return lines.join('\n');
}
