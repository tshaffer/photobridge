// R5: DustMagic started from a script, PhotoBridge waits, then checks the result.
// Usage: npx tsx r5.ts manual|auto|cancel   (manual and cancel need Ted in DustMagic's window)
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, openDocs, jsx } from "./ps.ts";
import { prepare, render, exportFrom, meanAbsDiff, checkFingerprints, checkTedDocs, save, sha } from "./cr.ts";

const which = (process.argv[2] ?? "manual") as "manual" | "auto" | "cancel";
const mode = which === "auto" ? "auto" : "manual";
const out = join(ROOT, "out", "r5"); mkdirSync(out, { recursive: true });
const ted = await openDocs();
checkFingerprints();
const w = prepare(`r5-${which}`);
const arwHash = sha(w.arw);
const rr = await render(w.arw, [], { keepOpen: true });
const id = rr.info.id;
const layers = () => jsx<{ layers: { name: string; kind: string; w: number; h: number }[]; bits: string; profile: string; width: number; height: number; history: number }>(`var d = docById(${id}); var L = [];
  for (var i=0;i<d.layers.length;i++){ var l = d.layers[i]; var b = l.bounds; L.push({name: l.name, kind: String(l.kind), w: b[2].as('px')-b[0].as('px'), h: b[3].as('px')-b[1].as('px')}); }
  return J({layers: L, bits: String(d.bitsPerChannel), profile: d.colorProfileName, width: d.width.as('px'), height: d.height.as('px'), history: d.historyStates.length});`);
const before = await layers();

console.log(`Starting DustMagic (${mode}) at ${new Date().toLocaleTimeString()}`);
const t0 = performance.now();
let error: string | null = null;
try {
  await jsx(`app.activeDocument = docById(${id});
    var s = function(x){ return stringIDToTypeID(x); }; var d = new ActionDescriptor();
    d.putString(s('dustmagicMode'), ${JSON.stringify(mode)}); d.putString(s('dustmagicScope'), 'active');
    d.putString(s('dustmagicProfile'), ''); d.putString(s('dustmagicProfileName'), '');
    d.putString(s('dustmagicResolution'), 'full'); d.putString(s('dustmagicOutput'), 'layer');
    executeAction(s('8c0f6a52-3f2e-4b7a-9d1e-5a7c2b9e4f13'), d, DialogModes.NO); return J(true);`, 1800);
} catch (e: any) { error = String(e.message ?? e).slice(-300); }
const ms = Math.round(performance.now() - t0);
const after = await layers();
const cleaned = after.layers.find((l) => l.name === "DustMagic Cleaned");
const R: any = { which, mode, ms, error, before, after,
  layerAdded: !!cleaned, originalKept: after.layers.some((l) => l.name === before.layers[0].name),
  sameSize: cleaned ? cleaned.w === after.width && cleaned.h === after.height : null, bits: after.bits, profile: after.profile };
if (cleaned) {
  // How much did DustMagic change? Compare the cleaned layer alone with the original alone, at full size in two regions.
  const exp = async (tag: string, onlyTop: boolean) => {
    await jsx(`var d = docById(${id}); d.layers[0].visible = ${onlyTop}; return J(true);`);
    await exportFrom(id, [{ kind: "region", x: 600, y: 1100, w: 1200, h: 1200, path: join(out, `${which}-${tag}-face.tif`), format: "tif8" }, { kind: "whole", long: 1600, path: join(out, `${which}-${tag}-whole.tif`), format: "tif8" }]);
  };
  await exp("cleaned", true); await exp("original", false);
  await jsx(`var d = docById(${id}); d.layers[0].visible = true; return J(true);`);
  R.change = { face: await meanAbsDiff(join(out, `${which}-cleaned-face.tif`), join(out, `${which}-original-face.tif`)), whole: await meanAbsDiff(join(out, `${which}-cleaned-whole.tif`), join(out, `${which}-original-whole.tif`)) };
}
await jsx(`closeId(${id}); return J(true);`);
R.arwUnchanged = sha(w.arw) === arwHash;
checkFingerprints(); await checkTedDocs(ted);
R.pass = which === "cancel" ? !R.layerAdded && !error : R.layerAdded && R.originalKept && R.sameSize && !error;
log("r5", R); save(join(ROOT, "log", `r5-${which}.json`), R);
console.log(JSON.stringify({ which, ms, error, layerAdded: R.layerAdded, originalKept: R.originalKept, sameSize: R.sameSize, bits: R.bits, profile: R.profile, change: R.change, pass: R.pass }, null, 1));
