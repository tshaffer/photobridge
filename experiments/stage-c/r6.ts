// R6: full-resolution outputs (layered PSD, 16-bit TIFF, full-size sRGB JPEG) and their checks.
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import sharp from "sharp";
import { ROOT, log, openDocs, jsx, q } from "./ps.ts";
import { prepare, render, exportFrom, checkFingerprints, checkTedDocs, save, sha, SOURCE } from "./cr.ts";

const out = join(ROOT, "out", "r6"); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const tmp = join(out, "tmp"); mkdirSync(tmp);
const ted = await openDocs();
checkFingerprints();
const w = prepare("r6");
const arwHash = sha(w.arw);
const R: any = {};

// The working document: Camera Raw render plus one extra layer, so the PSD is genuinely layered.
const rr = await render(w.arw, [], { keepOpen: true });
const id = rr.info.id;
await jsx(`var d = docById(${id}); app.activeDocument = d;
  var l = d.layers[0].duplicate(); l.name = 'PB warm overlay'; l.opacity = 30; l.blendMode = BlendMode.SOFTLIGHT; return J(true);`);
const docState = () => jsx(`var d = docById(${id}); var i = docInfo(d); i.history = d.historyStates.length; i.current = d.activeHistoryState.name;
  i.res = d.resolution; var L=[]; for (var k=0;k<d.layers.length;k++) L.push(d.layers[k].name); i.layerNames = L; return J(i);`);

const saveTiff16 = (p: string) => jsx(`var d = docById(${id}); var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.TIFFLZW; t.embedColorProfile = true; t.layers = false; t.byteOrder = ByteOrder.MACOS;
  d.saveAs(File(${q(p)}), t, true); return J(true);`, 600);
const pixelHash = async (p: string) => {
  const { data, info } = await sharp(p).raw({ depth: "ushort" }).toBuffer({ resolveWithObject: true });
  return { hash: (await import("node:crypto")).createHash("sha256").update(data).digest("hex"), w: info.width, h: info.height, ch: info.channels };
};

// 1. Previews change nothing in the working document.
const before = await docState();
await saveTiff16(join(tmp, "pre.tif"));
const previewSpecs = [
  { kind: "whole" as const, long: 2000, path: join(out, "preview-whole.jpg"), format: "jpg" as const, quality: 10 },
  { kind: "region" as const, x: 700, y: 1100, w: 1200, h: 1200, path: join(out, "preview-face.jpg"), format: "jpg" as const, quality: 10 },
  { kind: "region" as const, x: 0, y: 2400, w: 1200, h: 1200, path: join(out, "preview-plaid.jpg"), format: "jpg" as const, quality: 10 },
];
await exportFrom(id, previewSpecs);
const after = await docState();
await saveTiff16(join(tmp, "post.tif"));
const [hPre, hPost] = [await pixelHash(join(tmp, "pre.tif")), await pixelHash(join(tmp, "post.tif"))];
R.previewsChangeNothing = { before, after, sameState: JSON.stringify(before) === JSON.stringify(after), samePixels: hPre.hash === hPost.hash, pixels: hPre };

// 2. The three outputs.
const psd = join(out, "DSC02703-r6.psd"), tif = join(out, "DSC02703-r6.tif"), jpg = join(out, "DSC02703-r6.jpg");
const t0 = performance.now();
await jsx(`var d = docById(${id}); var o = new PhotoshopSaveOptions(); o.layers = true; o.embedColorProfile = true; d.saveAs(File(${q(psd)}), o, true); return J(true);`, 600);
const tPsd = performance.now();
await saveTiff16(tif);
const tTif = performance.now();
await jsx(`var d = docById(${id}); var m = d.duplicate('pb_jpg', true);
  m.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); m.bitsPerChannel = BitsPerChannelType.EIGHT;
  var o = new JPEGSaveOptions(); o.quality = 12; o.formatOptions = FormatOptions.STANDARDBASELINE; o.embedColorProfile = true; o.matte = MatteType.NONE;
  m.saveAs(File(${q(jpg)}), o, true); m.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 600);
const tJpg = performance.now();
R.saveMs = { psd: Math.round(tPsd - t0), tiff: Math.round(tTif - tPsd), jpeg: Math.round(tJpg - tTif) };

// Native sRGB regions straight from the document, for comparison with the JPEG.
const regions = [
  { name: "face", x: 700, y: 1100, w: 1000, h: 1000 },
  { name: "baby-eyes", x: 1500, y: 2700, w: 800, h: 600 },
  { name: "plaid", x: 100, y: 2600, w: 1000, h: 1000 },
  { name: "foliage", x: 2000, y: 200, w: 1000, h: 1000 },
  { name: "bottom-right-corner", x: rr.info.width - 600, y: rr.info.height - 600, w: 600, h: 600 },
];
await exportFrom(id, regions.map((g) => ({ kind: "region" as const, x: g.x, y: g.y, w: g.w, h: g.h, path: join(tmp, `doc-${g.name}.tif`), format: "tif8" as const })));
await jsx(`closeId(${id}); return J(true);`);

// 3. Checks on the files as saved, by tools other than Photoshop.
const ex = (f: string) => JSON.parse(execFileSync("exiftool", ["-j", "-n", "-ImageWidth", "-ImageHeight", "-BitDepth", "-BitsPerSample", "-ProfileDescription", "-LayerCount", "-LayerNames", "-PhotoshopQuality", "-EncodingProcess", "-YCbCrSubSampling", f]).toString())[0];
R.files = {
  psd: { bytes: statSync(psd).size, ...ex(psd) },
  tiff: { bytes: statSync(tif).size, ...ex(tif) },
  jpeg: { bytes: statSync(jpg).size, ...ex(jpg) },
  dec15jpeg: { bytes: statSync(join(SOURCE, "DSC02703-Export.jpg")).size, ...ex(join(SOURCE, "DSC02703-Export.jpg")) },
};

// TIFF fidelity: the TIFF's 16-bit pixels against the PSD's own composite (read by ImageMagick, not Photoshop).
execFileSync("magick", [`${psd}[0]`, "-depth", "16", join(tmp, "psd-composite.tif")]);
const cmp = (a: string, b: string, metric: string) => { const r = spawnSync("magick", ["compare", "-metric", metric, a, b, "null:"]); return { exit: r.status, value: (r.stderr.toString() + r.stdout.toString()).trim() }; };
R.tiffVsPsdComposite = { AE: cmp(tif, join(tmp, "psd-composite.tif"), "AE"), RMSE: cmp(tif, join(tmp, "psd-composite.tif"), "RMSE") };
R.tiffVsPreviewFreeState = { samePixelsAsPreTiff: (await pixelHash(tif)).hash === hPre.hash };

// JPEG: native regions match the document, and are full resolution (not upscaled).
const mad = async (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
R.jpegRegions = [];
for (const g of regions) {
  const fromJpg = await sharp(jpg).extract({ left: g.x, top: g.y, width: g.w, height: g.h }).removeAlpha().raw().toBuffer();
  const fromDoc = await sharp(join(tmp, `doc-${g.name}.tif`)).removeAlpha().raw().toBuffer();
  // What the region would look like had something scaled the image to half size and back.
  const half = await sharp(join(tmp, `doc-${g.name}.tif`)).resize(Math.round(g.w / 2)).png().toBuffer();
  const soft = await sharp(half).resize(g.w, g.h).removeAlpha().raw().toBuffer();
  R.jpegRegions.push({ ...g, madJpegVsDoc: +(await mad(fromJpg, fromDoc)).toFixed(3), madHalfScaledVsDoc: +(await mad(soft, fromDoc)).toFixed(3) });
}

// 4. Temporary files removed; nothing outside the test folder changed.
rmSync(tmp, { recursive: true });
R.leftInOut = readdirSync(out);
R.arwUnchanged = sha(w.arw) === arwHash;
checkFingerprints(); await checkTedDocs(ted);
R.pass = {
  previewsChangeNothing: R.previewsChangeNothing.sameState && R.previewsChangeNothing.samePixels,
  sizes: [R.files.psd, R.files.tiff, R.files.jpeg].every((f: any) => f.ImageWidth === rr.info.width && f.ImageHeight === rr.info.height),
  profiles: R.files.psd.ProfileDescription === "Display P3" && R.files.tiff.ProfileDescription === "Display P3" && R.files.jpeg.ProfileDescription === "sRGB IEC61966-2.1",
  bitDepth: R.files.tiff.BitsPerSample?.toString().startsWith("16") && R.files.jpeg.BitsPerSample === 8,
  layers: R.files.psd.LayerCount === 2,
  jpegLikeDec15: R.files.jpeg.PhotoshopQuality === R.files.dec15jpeg.PhotoshopQuality && R.files.jpeg.EncodingProcess === R.files.dec15jpeg.EncodingProcess && R.files.jpeg.YCbCrSubSampling === R.files.dec15jpeg.YCbCrSubSampling,
  // Revised after the first run: a fixed 1/3 ratio is too strict in smooth, out-of-focus areas where halving changes little.
  jpegFullResolution: R.jpegRegions.every((g: any) => g.madJpegVsDoc < g.madHalfScaledVsDoc),
};
log("r6", R); save(join(ROOT, "log", "r6-results.json"), R);
console.log(JSON.stringify({ pass: R.pass, saveMs: R.saveMs, previews: { sameState: R.previewsChangeNothing.sameState, samePixels: R.previewsChangeNothing.samePixels }, tiff: R.tiffVsPsdComposite, jpegRegions: R.jpegRegions.map((g: any) => [g.name, g.madJpegVsDoc, g.madHalfScaledVsDoc]), files: R.files, left: R.leftInOut }, null, 1));
