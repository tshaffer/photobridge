// R1: Camera Raw settings and geometry applied from the sidecar, without the Camera Raw window.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, openDocs } from "./ps.ts";
import { prepare, render, measure, meanAbsDiff, locate, setAttr, getAttr, maskBlock, GEOMETRY, crsFromDocXmp, sha, checkFingerprints, checkTedDocs, save, SOURCE } from "./cr.ts";

const w = prepare("r1");
const out = join(ROOT, "out", "r1"); mkdirSync(out, { recursive: true });
const ORIGINAL = readFileSync(w.xmp, "utf8");
const arwHash = sha(w.arw), acrHash = sha(w.acr);
const ted = await openDocs();
checkFingerprints();

const results: any = { cases: [] };
const ANALYSIS = 1200;

async function run(name: string, xml: string, expect?: (m: any, base: any) => boolean, crsKeys: string[] = []) {
  writeFileSync(w.xmp, xml);
  const written = sha(w.xmp);
  const r = await render(w.arw, [
    { kind: "whole", long: ANALYSIS, path: join(out, `${name}.tif`), format: "tif8" },
    { kind: "whole", long: 800, path: join(out, `${name}-800.jpg`), format: "jpg", quality: 10 },
  ]);
  const m = await measure(join(out, `${name}.tif`));
  const docCrs = crsFromDocXmp(r.docXmp, crsKeys);
  const c: any = {
    name, info: r.info, ms: r.ms, measure: m, docCrs,
    sidecarRewritten: sha(w.xmp) !== written,
    maskUnchangedInSidecar: maskBlock(readFileSync(w.xmp, "utf8")) === maskBlock(ORIGINAL),
    acrUnchanged: sha(w.acr) === acrHash, arwUnchanged: sha(w.arw) === arwHash,
    docHasMask: r.docXmp.includes("Facial Skin"),
  };
  if (expect) c.directionOk = expect(m, results.base?.measure);
  results.cases.push(c); log("r1", c);
  if (!c.acrUnchanged || !c.arwUnchanged) throw new Error(`STOP: ${name} changed the ARW or .acr`);
  checkFingerprints(); await checkTedDocs(ted);
  console.log(name, JSON.stringify({ wh: [r.info.width, r.info.height], bits: r.info.bits, profile: r.info.profile, ms: r.ms.total, dir: c.directionOk, docCrs }));
  return c;
}

// Baseline.
results.base = await run("base", ORIGINAL, undefined, ["Temperature", "Tint", "Exposure2012", "Highlights2012", "Shadows2012", ...GEOMETRY]);

// Eight global settings, one at a time, from the original.
const sliders: [string, string, (m: any, b: any) => boolean][] = [
  ["Exposure2012", "+0.50", (m, b) => m.meanL > b.meanL + 3],
  ["Contrast2012", "+40", (m, b) => m.sdL > b.sdL + 1],
  ["Highlights2012", "+20", (m, b) => m.highlightMean > b.highlightMean + 1],
  ["Shadows2012", "-20", (m, b) => m.shadowMean < b.shadowMean - 1],
  ["Whites2012", "+40", (m, b) => m.highlightMean > b.highlightMean + 1],
  ["Blacks2012", "-40", (m, b) => m.shadowMean < b.shadowMean - 1],
  ["Temperature", "5500", (m, b) => m.blueMinusRed < b.blueMinusRed - 2],
  ["Tint", "-10", (m, b) => m.greenMinusMagenta > b.greenMinusMagenta + 1],
];
for (const [key, val, ok] of sliders) {
  const xml = setAttr(ORIGINAL, `crs:${key}`, val);
  const c = await run(`${key}`, xml, ok, [key]);
  c.setTo = val; c.docMatches = Number(c.docCrs[key]) === Number(val);
  c.geometryUnchangedInSidecar = GEOMETRY.every((g) => getAttr(readFileSync(w.xmp, "utf8"), `crs:${g}`) === getAttr(ORIGINAL, `crs:${g}`));
}

// Geometry, actively changed.
const b = results.base.info;
const rot = await run("rotate90", setAttr(ORIGINAL, "tiff:Orientation", "1"), (m) => true, ["CropAngle"]);
rot.dimsSwapped = rot.info.width === b.height && rot.info.height === b.width;
const st = await run("straighten-2", setAttr(ORIGINAL, "crs:CropAngle", "-2.000000"), () => true, ["CropAngle"]);
st.docMatches = Number(st.docCrs.CropAngle) === -2;
// Crop: move the top edge in by 0.05 (sidecar coordinates are in the unrotated sensor frame).
const cr = await run("crop-top", setAttr(ORIGINAL, "crs:CropTop", "0.208748"), () => true, ["CropTop"]);
cr.docMatches = Number(cr.docCrs.CropTop) === 0.208748;
cr.locateInBase = await locate(join(out, "base.tif"), join(out, "crop-top.tif"), 600, Math.round(600 * cr.info.width / b.width));
cr.dims = [cr.info.width, cr.info.height];

// Reset to Ted's original sidecar.
const reset = await run("reset", ORIGINAL, undefined, []);
reset.diffFromBase = await meanAbsDiff(join(out, "base.tif"), join(out, "reset.tif"));

// Compare with the December 15 export (sRGB JPEG of the PSD, 3150 x 4678), to explain the size difference.
results.dec15 = await locate(join(out, "base.tif"), join(SOURCE, "DSC02703-Export.jpg"), 800, Math.round(800 * 3150 / b.width));

checkFingerprints(); await checkTedDocs(ted);
writeFileSync(w.xmp, ORIGINAL);
save(join(ROOT, "log", "r1-results.json"), results);
console.log(JSON.stringify({ rotate: { dims: [rot.info.width, rot.info.height], swapped: rot.dimsSwapped }, straighten: { dims: [st.info.width, st.info.height] }, crop: { dims: cr.dims, at: cr.locateInBase }, reset: reset.diffFromBase, dec15: results.dec15 }, null, 1));
