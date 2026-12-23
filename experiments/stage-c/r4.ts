// R4: a Photoshop face/skin mask with a Curves adjustment layer, compared with the original Camera Raw Facial Skin adjustment.
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ROOT, log, openDocs, jsx, q } from "./ps.ts";
import { prepare, render, exportFrom, checkFingerprints, checkTedDocs, save } from "./cr.ts";

const REGIONS = process.argv.includes("--regions");
const out = join(ROOT, "out", REGIONS ? "r4-regions" : "r4"); rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, "blind"), { recursive: true });
const ted = await openDocs();
checkFingerprints();
const R: any = {};
const AN = 1000; // analysis width-ish (long edge)
const FACES = { woman: { x: 650, y: 1150, w: 1000, h: 1100 }, baby: { x: 1450, y: 2250, w: 900, h: 800 } };

const w = prepare("r4");
const original = readFileSync(w.xmp, "utf8");
// A: Ted's settings with the Camera Raw Facial Skin adjustment.
await render(w.arw, [
  { kind: "whole", long: AN, path: join(out, "A.tif"), format: "tif8" },
  ...Object.entries(FACES).map(([n, g]) => ({ kind: "region" as const, ...g, path: join(out, `A-${n}.tif`), format: "tif8" as const })),
]);
// Off: the same settings with that adjustment switched off; this becomes the Photoshop working document.
writeFileSync(w.xmp, original.replace('crs:CorrectionActive="true"', 'crs:CorrectionActive="false"'));
const off = await render(w.arw, [{ kind: "whole", long: AN, path: join(out, "Off.tif"), format: "tif8" }], { keepOpen: true });
writeFileSync(w.xmp, original);
const id = off.info.id;

const AM = `var s = function(x){ return stringIDToTypeID(x); }, c = function(x){ return charIDToTypeID(x); };
function setCurve(pts){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putEnumerated(c('AdjL'), c('Ordn'), c('Trgt')); d.putReference(c('null'), r);
  var d2 = new ActionDescriptor(); d2.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindCustom'));
  var l = new ActionList(); var cd = new ActionDescriptor(); var cr = new ActionReference(); cr.putEnumerated(c('Chnl'), c('Chnl'), c('Cmps')); cd.putReference(c('Chnl'), cr);
  var pl = new ActionList(); for (var i=0;i<pts.length;i++){ var p = new ActionDescriptor(); p.putDouble(c('Hrzn'), pts[i][0]); p.putDouble(c('Vrtc'), pts[i][1]); pl.putObject(c('Pnt '), p); }
  cd.putList(c('Crv '), pl); l.putObject(c('CrvA'), cd); d2.putList(c('Adjs'), l); d.putObject(c('T   '), c('Crvs'), d2); executeAction(c('setd'), d, DialogModes.NO); }`;

// 1. Selection: Color Range > Skin Tones with face detection, saved as a channel; then a Curves layer through it.
const t0 = performance.now();
R.select = await jsx(`${AM} var d = docById(${id}); app.activeDocument = d;
  var x = new ActionDescriptor(); x.putInteger(c('Fzns'), 20); x.putEnumerated(c('Clrs'), c('Clrs'), s('skinTone'));
  x.putBoolean(s('UseFacesKey'), true); x.putInteger(s('colorModel'), 0); executeAction(c('ClrR'), x, DialogModes.NO);
  if (${REGIONS}) {
    var tmp = d.channels.add(); tmp.name = 'PB tmp'; d.selection.store(tmp);
    var ell = ${JSON.stringify([[1190, 760, 2376, 1640], [2520, 1520, 3090, 2210]])};
    for (var k = 0; k < ell.length; k++) { var e = new ActionDescriptor(); var rf = new ActionReference(); rf.putProperty(c('Chnl'), c('fsel')); e.putReference(c('null'), rf);
      var o = new ActionDescriptor(); o.putUnitDouble(c('Top '), c('#Pxl'), ell[k][0]); o.putUnitDouble(c('Left'), c('#Pxl'), ell[k][1]); o.putUnitDouble(c('Btom'), c('#Pxl'), ell[k][2]); o.putUnitDouble(c('Rght'), c('#Pxl'), ell[k][3]);
      e.putObject(c('T   '), c('Elps'), o); e.putBoolean(c('AntA'), true); executeAction(k === 0 ? c('setd') : c('AddT'), e, DialogModes.NO); }
    d.selection.feather(UnitValue(30, 'px'));
    d.selection.load(tmp, SelectionType.INTERSECT); tmp.remove();
  }
  var b = null; try { var bb = d.selection.bounds; b = [bb[0].as('px'), bb[1].as('px'), bb[2].as('px'), bb[3].as('px')]; } catch (e) { b = 'none: ' + e; }
  var ch = d.channels.add(); ch.name = 'PB skin'; d.selection.store(ch); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  var m = new ActionDescriptor(); var r = new ActionReference(); r.putClass(c('AdjL')); m.putReference(c('null'), r);
  var u = new ActionDescriptor(); u.putString(c('Nm  '), 'PB face lift'); var t = new ActionDescriptor(); t.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindDefault'));
  u.putObject(c('Type'), c('Crvs'), t); m.putObject(c('Usng'), c('AdjL'), u); executeAction(c('Mk  '), m, DialogModes.NO);
  d.selection.deselect(); return J({bounds: b, layers: d.layers.length, kind: String(d.activeLayer.kind)});`, 180);
R.selectMs = Math.round(performance.now() - t0);
console.log("select", JSON.stringify(R.select), R.selectMs, "ms");

// 2. Masks as images: original = where A and Off differ; Photoshop = the saved channel.
async function lum(p: string) { const { data, info } = await sharp(p).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const L = new Float32Array(info.width * info.height); for (let i = 0; i < L.length; i++) L[i] = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2]; return { L, w: info.width, h: info.height }; }
const A = await lum(join(out, "A.tif")), O = await lum(join(out, "Off.tif"));
const M = A.L.map((v, i) => (v - O.L[i] > 0.75 ? 1 : 0));
// Photoshop mask: fill a temporary red layer through the channel, export, compare with Off.
await jsx(`var d = docById(${id}); app.activeDocument = d; d.selection.load(d.channels.getByName('PB skin'));
  var l = d.artLayers.add(); l.name = 'tmp mask view'; var col = new SolidColor(); col.rgb.red = 255; col.rgb.green = 0; col.rgb.blue = 0; d.selection.fill(col); d.selection.deselect();
  var adj = d.layers[1]; adj.visible = false; return J(true);`);
await exportFrom(id, [{ kind: "whole", long: AN, path: join(out, "PSmaskview.tif"), format: "tif8" }]);
await jsx(`var d = docById(${id}); d.layers[0].remove(); d.layers[0].visible = true; return J(d.layers.length);`);
const { data: mv } = await sharp(join(out, "PSmaskview.tif")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { data: ov } = await sharp(join(out, "Off.tif")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const P = new Float32Array(A.L.length);
for (let i = 0; i < P.length; i++) { const red = mv[i * 3] - mv[i * 3 + 1] - (ov[i * 3] - ov[i * 3 + 1]); P[i] = Math.max(0, Math.min(1, red / 200)); }
let inter = 0, uni = 0, pSum = 0, pOut = 0, mSum = 0, mMiss = 0;
for (let i = 0; i < P.length; i++) { const p = P[i] > 0.5 ? 1 : 0, m = M[i]; inter += p & m; uni += p | m; pSum += p; mSum += m; if (p && !m) pOut++; if (m && !p) mMiss++; }
R.coverage = { iou: +(inter / uni).toFixed(3), photoshopMaskPx: pSum, originalMaskPx: mSum, photoshopOutsideOriginal: +(pOut / pSum).toFixed(3), originalNotCovered: +(mMiss / mSum).toFixed(3) };
// Overlay picture: original mask in green, Photoshop mask in magenta, over the photo.
const ov2 = Buffer.from(ov);
for (let i = 0; i < P.length; i++) { if (M[i]) ov2[i * 3 + 1] = Math.min(255, ov2[i * 3 + 1] + 110); if (P[i] > 0.5) { ov2[i * 3] = Math.min(255, ov2[i * 3] + 110); ov2[i * 3 + 2] = Math.min(255, ov2[i * 3 + 2] + 110); } }
await sharp(ov2, { raw: { width: A.w, height: A.h, channels: 3 } }).jpeg({ quality: 90 }).toFile(join(out, "mask-overlay.jpg"));
console.log("coverage", JSON.stringify(R.coverage));

// 3. Tune the curve so brightness inside the original mask area matches A.
const target = (() => { let s = 0, n = 0; for (let i = 0; i < M.length; i++) if (M[i]) { s += A.L[i]; n++; } return s / n; })();
const offMean = (() => { let s = 0, n = 0; for (let i = 0; i < M.length; i++) if (M[i]) { s += O.L[i]; n++; } return s / n; })();
const curve = (k: number) => [[0, 0], [64, 64 + 1.3 * k], [128, 128 + k], [192, 192 + 0.5 * k], [255, 255]];
async function trial(k: number) {
  await jsx(`${AM} var d = docById(${id}); app.activeDocument = d; d.activeLayer = d.layers[0]; setCurve(${JSON.stringify(curve(k))}); return J(true);`);
  const p = join(out, `B-k${k}.tif`); await exportFrom(id, [{ kind: "whole", long: AN, path: p, format: "tif8" }]);
  const B = await lum(p); let s = 0, n = 0; for (let i = 0; i < M.length; i++) if (M[i]) { s += B.L[i]; n++; } return s / n;
}
const tries: [number, number][] = [];
for (const k of [2, 6]) tries.push([k, await trial(k)]);
const [[k1, m1], [k2, m2]] = tries;
const kBest = +(k1 + ((target - m1) * (k2 - k1)) / (m2 - m1)).toFixed(2);
const mBest = await trial(kBest);
R.tuning = { targetMeanInMask: +target.toFixed(2), offMeanInMask: +offMean.toFixed(2), tries, kBest, achieved: +mBest.toFixed(2) };
console.log("tuning", JSON.stringify(R.tuning));

// 4. Blind pair for Ted: face regions from A (Camera Raw) and B (Photoshop), labels shuffled.
await exportFrom(id, Object.entries(FACES).map(([n, g]) => ({ kind: "region" as const, ...g, path: join(out, `B-${n}.tif`), format: "tif8" as const })));
const swap = Math.random() < 0.5;
R.blindKey = { left: swap ? "B (Photoshop)" : "A (Camera Raw original)", right: swap ? "A (Camera Raw original)" : "B (Photoshop)" };
for (const n of Object.keys(FACES)) {
  const [l, r] = swap ? [`B-${n}.tif`, `A-${n}.tif`] : [`A-${n}.tif`, `B-${n}.tif`];
  const g = (FACES as any)[n];
  await sharp({ create: { width: g.w * 2 + 40, height: g.h, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .composite([{ input: join(out, l), left: 0, top: 0 }, { input: join(out, r), left: g.w + 40, top: 0 }]).jpeg({ quality: 95 }).toFile(join(out, "blind", `${n}-left-vs-right.jpg`));
}
writeFileSync(join(ROOT, "log", REGIONS ? "r4-regions-blind-key.json" : "r4-blind-key.json"), JSON.stringify(R.blindKey));

// 5. Save the layered PSD and check the adjustment layer and its mask survive.
const psd = join(out, REGIONS ? "r4-regions-photoshop-mask.psd" : "r4-photoshop-mask.psd");
await jsx(`var d = docById(${id}); var o = new PhotoshopSaveOptions(); o.layers = true; o.alphaChannels = true; d.saveAs(File(${q(psd)}), o, true); d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 300);
R.reopened = await jsx(`var s = function(x){ return stringIDToTypeID(x); }, c = function(x){ return charIDToTypeID(x); };
  app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(psd)})); app.activeDocument = d; d.activeLayer = d.layers[0];
  var r = new ActionReference(); r.putEnumerated(c('Lyr '), c('Ordn'), c('Trgt')); var ld = executeActionGet(r);
  var res = {layers: d.layers.length, top: d.layers[0].name, kind: String(d.layers[0].kind), hasUserMask: ld.getBoolean(s('hasUserMask'))}; d.close(SaveOptions.DONOTSAVECHANGES); return J(res);`, 300);
console.log("reopened", JSON.stringify(R.reopened));

checkFingerprints(); await checkTedDocs(ted);
const { blindKey, ...shown } = R;
log("r4", { regions: REGIONS, ...shown }); save(join(ROOT, "log", REGIONS ? "r4-regions-results.json" : "r4-results.json"), shown);
