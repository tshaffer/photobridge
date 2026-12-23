// R7: preview coordinates -> full-resolution regions. Tests the arithmetic, not ChatGPT's eye (that is Stage D).
import { mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ROOT, log, openDocs, jsx, q } from "./ps.ts";
import { prepare, render, exportFrom, checkFingerprints, checkTedDocs, save } from "./cr.ts";

const out = join(ROOT, "out", "r7"); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const ted = await openDocs();
checkFingerprints();
const W = 3203, H = 4751, PREVIEW_LONG = 2000, REGION = 1200;

// ---- The mapping PhotoBridge would use (pixel-centre convention, per axis) ----
export function previewSize(w: number, h: number, long: number) { const s = long / Math.max(w, h); return { pw: Math.round(w * s), ph: Math.round(h * s) }; }
export function toFull(px: number, py: number, pw: number, ph: number, w: number, h: number) {
  return { x: (px + 0.5) * (w / pw) - 0.5, y: (py + 0.5) * (h / ph) - 0.5 };
}
export function toPreview(x: number, y: number, pw: number, ph: number, w: number, h: number) {
  return { px: (x + 0.5) * (pw / w) - 0.5, py: (y + 0.5) * (ph / h) - 0.5 };
}
/** A native region of up to size x size centred on (cx, cy), clipped to the image, never shifted. */
export function regionAround(cx: number, cy: number, size: number, w: number, h: number) {
  const x0 = Math.round(cx) - Math.floor(size / 2), y0 = Math.round(cy) - Math.floor(size / 2);
  const x = Math.max(0, x0), y = Math.max(0, y0);
  return { x, y, w: Math.min(w, x0 + size) - x, h: Math.min(h, y0 + size) - y };
}
const { pw, ph } = previewSize(W, H, PREVIEW_LONG);
const R: any = { preview: [pw, ph] };

// ---- Part 1: marker image ----
const markers = [
  [0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1], [Math.floor(W / 2), Math.floor(H / 2)],
  [Math.floor(W / 2), 0], [0, Math.floor(H / 2)], [W - 1, 3001], [1234, H - 1], [2777, 1499], [455, 3888], [1601, 777],
];
const buf = Buffer.alloc(W * H * 3);
const set = (x: number, y: number, r: number, g: number, b: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x, y, 118, 118, 118);
for (const [mx, my] of markers) { for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) set(mx + dx, my + dy, 0, 0, 0); set(mx, my, 255, 0, 0); }
const markerPng = join(out, "markers.png");
await sharp(buf, { raw: { width: W, height: H, channels: 3 } }).png().toFile(markerPng);
const md = await jsx(`app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(markerPng)})); d.bitsPerChannel = BitsPerChannelType.SIXTEEN; return J(docInfo(d));`);

/** Find the red pixel in an exported region. */
async function findRed(p: string) {
  const { data, info } = await sharp(p).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let best = -1e9, bx = -1, by = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) { const i = (y * info.width + x) * 3; const v = data[i] - data[i + 1]; if (v > best) { best = v; bx = x; by = y; } }
  return { x: bx, y: by, w: info.width, h: info.height, strength: best };
}

R.markers = [];
for (const [mx, my] of markers) {
  const p = toPreview(mx, my, pw, ph, W, H);           // where the marker sits in the preview (sub-pixel)
  const f = toFull(p.px, p.py, pw, ph, W, H);           // converted back
  const g = regionAround(f.x, f.y, REGION, W, H);
  const tif = join(out, `m-${mx}-${my}.tif`), jpg = join(out, `m-${mx}-${my}.jpg`);
  const dims = await exportFrom(md.id, [{ kind: "region", ...g, path: tif, format: "tif8" }, { kind: "region", ...g, path: jpg, format: "jpg", quality: 10 }]);
  const red = await findRed(tif);
  const found = { x: g.x + red.x, y: g.y + red.y };
  R.markers.push({ marker: [mx, my], preview: [+p.px.toFixed(2), +p.py.toFixed(2)], converted: [+f.x.toFixed(3), +f.y.toFixed(3)], region: g, exported: dims[0], found,
    conversionErr: Math.max(Math.abs(f.x - mx), Math.abs(f.y - my)), foundErr: Math.max(Math.abs(found.x - mx), Math.abs(found.y - my)),
    nativeSize: dims[0].w === g.w && dims[0].h === g.h, jpgBytes: statSync(jpg).size });
}
// Rounded preview coordinates, as a person or model would read them: error stays within one preview pixel.
R.roundedPreviewMaxErr = Math.max(...markers.map(([mx, my]) => { const p = toPreview(mx, my, pw, ph, W, H); const f = toFull(Math.round(p.px), Math.round(p.py), pw, ph, W, H); return Math.max(Math.abs(f.x - mx), Math.abs(f.y - my)); }));
await jsx(`closeId(${md.id}); return J(true);`);

// ---- Part 2: the cropped and straightened DSC02703 render: regions equal the full-size pixels ----
const w = prepare("r7");
const rr = await render(w.arw, [], { keepOpen: true });
const full = join(out, "render-full.tif");
await exportFrom(rr.info.id, [{ kind: "region", x: 0, y: 0, w: rr.info.width, h: rr.info.height, path: full, format: "tif8" }]);
const features = [["woman's left eye", 1040, 1720], ["baby's nose", 1870, 2950], ["watch face", 1010, 3460], ["top-left corner", 5, 5], ["bottom-right corner", rr.info.width - 3, rr.info.height - 3]] as const;
const ps = previewSize(rr.info.width, rr.info.height, PREVIEW_LONG);
R.render = [];
for (const [name, fx, fy] of features) {
  const p = toPreview(fx, fy, ps.pw, ps.ph, rr.info.width, rr.info.height);
  const f = toFull(p.px, p.py, ps.pw, ps.ph, rr.info.width, rr.info.height);
  const g = regionAround(f.x, f.y, REGION, rr.info.width, rr.info.height);
  const tif = join(out, `f-${name.replace(/\W+/g, "-")}.tif`);
  await exportFrom(rr.info.id, [{ kind: "region", ...g, path: tif, format: "tif8" }]);
  const a = await sharp(tif).removeAlpha().raw().toBuffer();
  // Best alignment of the region against the full-size image, searching +/-2 px.
  let best = { dx: 0, dy: 0, mad: 1e9 }; let nextBest = 1e9;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = g.x + dx, y = g.y + dy; if (x < 0 || y < 0 || x + g.w > rr.info.width || y + g.h > rr.info.height) continue;
    const b = await sharp(full).extract({ left: x, top: y, width: g.w, height: g.h }).removeAlpha().raw().toBuffer();
    let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); s /= a.length;
    if (s < best.mad) { nextBest = best.mad; best = { dx, dy, mad: s }; } else if (s < nextBest) nextBest = s;
  }
  R.render.push({ name, at: [fx, fy], region: g, bestOffset: best, nextBestMad: nextBest });
}
await jsx(`closeId(${rr.info.id}); return J(true);`);
rmSync(full);

checkFingerprints(); await checkTedDocs(ted);
R.pass = {
  conversionWithin1px: R.markers.every((m: any) => m.conversionErr <= 1),
  markerFoundWithin1px: R.markers.every((m: any) => m.foundErr <= 1),
  edgesClippedNotShifted: R.markers.every((m: any) => m.region.x >= 0 && m.region.y >= 0),
  nativeResolution: R.markers.every((m: any) => m.nativeSize),
  under3MiB: R.markers.every((m: any) => m.jpgBytes < 3 * 1024 * 1024),
  // Separate 16-to-8-bit conversions dither slightly differently, so allow < 1 level and require a clear margin over any shift.
  renderRegionsAligned: R.render.every((r: any) => r.bestOffset.dx === 0 && r.bestOffset.dy === 0 && r.bestOffset.mad < 1 && r.nextBestMad > 3 * r.bestOffset.mad),
};
log("r7", R); save(join(ROOT, "log", "r7-results.json"), R);
console.log(JSON.stringify({ pass: R.pass, preview: R.preview, roundedPreviewMaxErr: R.roundedPreviewMaxErr, markers: R.markers.map((m: any) => [m.marker, m.found, m.foundErr, m.region.w + "x" + m.region.h, Math.round(m.jpgBytes / 1024) + "KB"]), render: R.render.map((r: any) => [r.name, r.bestOffset, +r.nextBestMad.toFixed(2)]) }, null, 0));
