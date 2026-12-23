// Camera Raw by sidecar + scripted open; file checks; image measurements.
import { createHash } from "node:crypto";
import { chmodSync, cpSync, mkdirSync, readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ROOT, LOG, jsx, q, openDocs } from "./ps.ts";

export const ORIG_DIR = "/Volumes/ShMedia/Tedography/Slides/Hand Edits/T002";
export const SOURCE = join(ROOT, "source");

export const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

/** Stop-immediately check: originals and source copies unchanged, Ted's open documents unchanged. */
export class IntegrityError extends Error {}
export function checkFingerprints() {
  for (const [file, base] of [["originals.sha256", ORIG_DIR], ["copies.sha256", SOURCE]] as const) {
    for (const line of readFileSync(join(LOG, file), "utf8").trim().split("\n")) {
      const [hash, rel] = line.split(/\s+/, 2);
      const got = sha(join(base, rel));
      if (got !== hash) throw new IntegrityError(`${base}/${rel} changed: ${hash} -> ${got}`);
    }
  }
}
export async function checkTedDocs(before: { id: number; name: string; saved: boolean }[]) {
  const now = await openDocs();
  for (const d of before) {
    const n = now.find((x) => x.id === d.id);
    if (!n || n.name !== d.name || n.saved !== d.saved) throw new IntegrityError(`Ted's document changed: ${JSON.stringify(d)} -> ${JSON.stringify(n)}`);
  }
}

/** A fresh working folder with copies of the ARW, sidecar and mask file. */
export function prepare(name: string) {
  const dir = join(ROOT, "work", name);
  mkdirSync(dir, { recursive: true });
  for (const ext of ["ARW", "xmp", "acr"]) { const t = join(dir, `DSC02703.${ext}`); if (existsSync(t)) chmodSync(t, 0o644); cpSync(join(SOURCE, `DSC02703.${ext}`), t); chmodSync(t, 0o644); }
  return { dir, arw: join(dir, "DSC02703.ARW"), xmp: join(dir, "DSC02703.xmp"), acr: join(dir, "DSC02703.acr") };
}

// ---- Sidecar editing -------------------------------------------------------

export function setAttr(xml: string, qname: string, value: string): string {
  const re = new RegExp(`(\\s${qname.replace(":", "\\:")}=")[^"]*(")`);
  if (re.test(xml)) return xml.replace(re, `$1${value}$2`);
  // Not present: insert before crs:HasSettings on the main description.
  return xml.replace(/(\n\s*)crs:HasSettings=/, `$1${qname}="${value}"$1crs:HasSettings=`);
}
export function getAttr(xml: string, qname: string): string | null {
  const m = xml.match(new RegExp(`\\s${qname.replace(":", "\\:")}="([^"]*)"`));
  return m ? m[1] : null;
}
/** The mask block, for byte-identical comparison. */
export const maskBlock = (xml: string) => xml.slice(xml.indexOf("<crs:MaskGroupBasedCorrections>"), xml.indexOf("</crs:MaskGroupBasedCorrections>"));
export const GEOMETRY = ["CropTop", "CropLeft", "CropBottom", "CropRight", "CropAngle", "HasCrop"];

/** Read crs values from the opened document's XMP (element or attribute form). */
export function crsFromDocXmp(x: string, keys: string[]) {
  const o: Record<string, string | null> = {};
  for (const k of keys) {
    const m = x.match(new RegExp(`<crs:${k}>([^<]*)</crs:${k}>`)) ?? x.match(new RegExp(`crs:${k}="([^"]*)"`));
    o[k] = m ? m[1] : null;
  }
  return o;
}

// ---- Rendering ---------------------------------------------------------------

export type Export =
  | { kind: "whole"; long: number; path: string; format: "jpg" | "tif8"; quality?: number }
  | { kind: "region"; x: number; y: number; w: number; h: number; path: string; format: "jpg" | "tif8"; quality?: number };

const EXPORT_FN = `
function exportOne(d, e){
  var dup = d.duplicate('pb_tmp_' + new Date().getTime(), true);
  if (e.kind === 'region') {
    dup.crop([UnitValue(e.x,'px'), UnitValue(e.y,'px'), UnitValue(e.x+e.w,'px'), UnitValue(e.y+e.h,'px')]);
  } else {
    var w = dup.width.as('px'), h = dup.height.as('px'); var s = e.long / Math.max(w,h);
    if (s < 1) dup.resizeImage(UnitValue(Math.round(w*s),'px'), UnitValue(Math.round(h*s),'px'), undefined, ResampleMethod.BICUBIC);
  }
  dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false);
  dup.bitsPerChannel = BitsPerChannelType.EIGHT;
  var r = {w: dup.width.as('px'), h: dup.height.as('px')};
  if (e.format === 'jpg') { var o = new JPEGSaveOptions(); o.quality = e.quality || 10; o.embedColorProfile = true; dup.saveAs(File(e.path), o, true); }
  else { var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.NONE; t.embedColorProfile = true; t.layers = false; t.alphaChannels = false; t.spotColor = false; dup.saveAs(File(e.path), t, true); }
  dup.close(SaveOptions.DONOTSAVECHANGES);
  return r;
}`;

export interface RenderResult {
  info: { id: number; width: number; height: number; bits: string; mode: string; profile: string | null; layers: number };
  docXmp: string; ms: { open: number; exports: number[]; close: number; total: number }; exports: { w: number; h: number }[];
}

/** Open the ARW with dialogs off, make the requested exports, close without saving (unless keepOpen). */
export async function render(arw: string, exports: Export[], opts: { keepOpen?: boolean } = {}): Promise<RenderResult> {
  const t0 = performance.now();
  const r = await jsx(`${EXPORT_FN}
    app.displayDialogs = DialogModes.NO;
    var T = function(){ return new Date().getTime(); };
    var a = T(); var d = app.open(File(${q(arw)})); var b = T();
    var info = docInfo(d); var x = d.xmpMetadata.rawData;
    var ex = ${JSON.stringify(exports)}; var times = [], dims = [];
    for (var i=0;i<ex.length;i++){ var s=T(); dims.push(exportOne(d, ex[i])); times.push(T()-s); }
    var c = T(); ${opts.keepOpen ? "" : "d.close(SaveOptions.DONOTSAVECHANGES);"} var e = T();
    return J({info: info, docXmp: x, ms: {open: b-a, exports: times, close: e-c}, exports: dims});`, 600);
  r.ms.total = Math.round(performance.now() - t0);
  return r;
}

export async function exportFrom(docId: number, exports: Export[]) {
  return jsx<{ w: number; h: number }[]>(`${EXPORT_FN}
    var d = docById(${docId}); if (!d) throw new Error('document gone');
    var ex = ${JSON.stringify(exports)}; var dims = []; for (var i=0;i<ex.length;i++) dims.push(exportOne(d, ex[i])); return J(dims);`, 600);
}
export const closeDoc = (id: number) => jsx(`closeId(${id}); return J(true);`);

// ---- Measurements --------------------------------------------------------------

export async function measure(path: string) {
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const L = new Float64Array(n);
  let R = 0, G = 0, B = 0;
  for (let i = 0, j = 0; i < n; i++, j += info.channels) {
    const r = data[j], g = data[j + 1], b = data[j + 2];
    R += r; G += g; B += b; L[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const sorted = Float64Array.from(L).sort();
  const pct = (p: number) => sorted[Math.min(n - 1, Math.floor(p * n))];
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
  const avg = (a: number, b: number) => { let s = 0; const i0 = Math.floor(a * n), i1 = Math.floor(b * n); for (let i = i0; i < i1; i++) s += sorted[i]; return s / (i1 - i0); };
  return {
    w: info.width, h: info.height, meanL: mean, sdL: sd,
    shadowMean: avg(0.02, 0.25), highlightMean: avg(0.75, 0.98), p005: pct(0.005), p995: pct(0.995),
    blueMinusRed: (B - R) / n, greenMinusMagenta: (G - (R + B) / 2) / n,
  };
}

/** Mean absolute difference per channel value between two same-size images. */
export async function meanAbsDiff(a: string, b: string) {
  const A = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const B = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (A.info.width !== B.info.width || A.info.height !== B.info.height) return { sizeMismatch: [A.info.width, A.info.height, B.info.width, B.info.height] };
  let s = 0, max = 0;
  for (let i = 0; i < A.data.length; i++) { const d = Math.abs(A.data[i] - B.data[i]); s += d; if (d > max) max = d; }
  return { mad: s / A.data.length, max };
}

/** Grayscale float image at a given scale, for matching. */
async function gray(path: string, width?: number) {
  const img = sharp(path).removeAlpha().greyscale();
  const { data, info } = await (width ? img.resize({ width }) : img).raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, d: Float32Array.from(data) };
}
/**
 * Find where `needle` (scaled by `scale` relative to `hay`) sits inside `hay`, by exhaustive search
 * of zero-mean normalized correlation. Coordinates are in hay pixels at hay's working width.
 */
export async function locate(hayPath: string, needlePath: string, hayWidth: number, needleWidth: number) {
  const H = await gray(hayPath, hayWidth), N = await gray(needlePath, needleWidth);
  // Subsample the needle on a 2-px grid; zero-mean, unit-norm.
  const pts: number[] = [], vals: number[] = [];
  for (let j = 0; j < N.h; j += 2) for (let i = 0; i < N.w; i += 2) { pts.push(j * H.w + i); vals.push(N.d[j * N.w + i]); }
  const nm = vals.reduce((s, v) => s + v, 0) / vals.length;
  const nz = vals.map((v) => v - nm); const nn = Math.sqrt(nz.reduce((s, v) => s + v * v, 0));
  const cnt = vals.length;
  let best = { x: 0, y: 0, score: -2 };
  for (let y = 0; y + N.h <= H.h; y++) for (let x = 0; x + N.w <= H.w; x++) {
    const o = y * H.w + x; let s = 0, hs = 0, hss = 0;
    for (let k = 0; k < cnt; k++) { const h = H.d[o + pts[k]]; hs += h; hss += h * h; s += h * nz[k]; }
    const hv = Math.sqrt(Math.max(1e-9, hss - (hs * hs) / cnt));
    const score = s / (hv * nn);
    if (score > best.score) best = { x, y, score };
  }
  return { ...best, hay: [H.w, H.h], needle: [N.w, N.h] };
}

export function save(path: string, v: unknown) { writeFileSync(path, JSON.stringify(v, null, 1)); }
export const exists = existsSync;
export const mtime = (p: string) => statSync(p).mtimeMs;
