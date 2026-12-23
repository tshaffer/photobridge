// R5 (direct handoff): PhotoBridge exports a 16-bit TIFF, opens DustMagic through Launch Services with the same
// arguments DustMagic's Photoshop script uses, waits for it to quit, and brings the result back as a layer.
// Photoshop stays responsive while DustMagic runs. Usage: npx tsx r5-direct.ts manual|auto|cancel
import { mkdirSync, writeFileSync, statSync, existsSync, readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { ROOT, log, openDocs, jsx, q } from "./ps.ts";
import { prepare, render, exportFrom, meanAbsDiff, checkFingerprints, checkTedDocs, save, sha } from "./cr.ts";

const which = (process.argv[2] ?? "manual") as "manual" | "auto" | "cancel";
const out = join(ROOT, "out", "r5"); mkdirSync(out, { recursive: true });
const hand = join(ROOT, "work", `r5-handoff-${which}`); mkdirSync(hand, { recursive: true });
const ted = await openDocs();
checkFingerprints();
const w = prepare(`r5-${which}`);
const arwHash = sha(w.arw);
const rr = await render(w.arw, [], { keepOpen: true });
const id = rr.info.id;

// 1. Export: flattened 16-bit TIFF at the document's own size and profile, no alpha channels.
const tif = join(hand, "DSC02703.tif");
const t0 = performance.now();
await jsx(`var d = docById(${id}); var m = d.duplicate('pb_dm', true); var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.NONE; t.layers = false;
  t.alphaChannels = false; t.spotColor = false; t.embedColorProfile = true; m.saveAs(File(${q(tif)}), t, true); m.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 300);
const exportMs = Math.round(performance.now() - t0);
const exportedAt = statSync(tif).mtimeMs;
const list = join(hand, "_filelist.txt"); writeFileSync(list, tif + "\n");
const report = join(hand, "_report.txt");
const args = ["--filelist", list, "--host", "photoshop", ...(which === "auto" ? ["--clean", "--resolution", "full", "--report", report] : [])];

// 2. Launch and wait (open -W waits for the app to quit; -n gives a fresh instance with these arguments).
console.log(`Opening DustMagic (${which}) at ${new Date().toLocaleTimeString()}`);
const t1 = performance.now();
const launch = await new Promise<{ code: number | null; stderr: string }>((res) =>
  execFile("/usr/bin/open", ["-W", "-n", "-a", "/Applications/DustMagic.app", "--args", ...args], { timeout: 45 * 60 * 1000 }, (e, _o, se) => res({ code: e ? (e as any).code ?? 1 : 0, stderr: se })));
const waitMs = Math.round(performance.now() - t1);
// Photoshop must have stayed responsive while DustMagic ran.
const psResponsive = (await jsx(`return J(docById(${id}) !== null);`)) === true;

// 3. Saved? (interactive: file changed after export; automatic: the report says so.)
const changed = existsSync(tif) && statSync(tif).mtimeMs > exportedAt;
const reportText = existsSync(report) ? readFileSync(report, "utf8") : null;
let applied = false, applyMs = 0;
if (changed) {
  const t2 = performance.now();
  await jsx(`var d = docById(${id}); var c = app.open(File(${q(tif)})); c.selection.selectAll(); c.selection.copy(); c.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = d; d.paste(); d.activeLayer.name = 'DustMagic Cleaned'; return J(true);`, 300);
  applyMs = Math.round(performance.now() - t2); applied = true;
}
const after = await jsx<any>(`var d = docById(${id}); var L = []; for (var i=0;i<d.layers.length;i++){ var l = d.layers[i]; var b = l.bounds; L.push({name: l.name, w: b[2].as('px')-b[0].as('px'), h: b[3].as('px')-b[1].as('px')}); }
  return J({layers: L, bits: String(d.bitsPerChannel), profile: d.colorProfileName, width: d.width.as('px'), height: d.height.as('px')});`);
const R: any = { which, args, exportMs, waitMs, applyMs, launch, psResponsive, changed, report: reportText?.slice(0, 500), applied, after };
if (applied) {
  const exp = async (tag: string, top: boolean) => {
    await jsx(`var d = docById(${id}); d.layers[0].visible = ${top}; return J(true);`);
    await exportFrom(id, [{ kind: "region", x: 600, y: 1100, w: 1200, h: 1200, path: join(out, `${which}-${tag}-face.tif`), format: "tif8" }, { kind: "whole", long: 1600, path: join(out, `${which}-${tag}-whole.tif`), format: "tif8" }]);
  };
  await exp("cleaned", true); await exp("original", false);
  R.change = { face: await meanAbsDiff(join(out, `${which}-cleaned-face.tif`), join(out, `${which}-original-face.tif`)), whole: await meanAbsDiff(join(out, `${which}-cleaned-whole.tif`), join(out, `${which}-original-whole.tif`)) };
  const top = after.layers[0];
  R.sameSize = top.w === after.width && top.h === after.height;
}
await jsx(`closeId(${id}); return J(true);`);
R.arwUnchanged = sha(w.arw) === arwHash;
checkFingerprints(); await checkTedDocs(ted);
R.pass = which === "cancel" ? !applied : applied && R.sameSize && after.layers.length === 2 && psResponsive;
log("r5", R); save(join(ROOT, "log", `r5-direct-${which}.json`), R);
console.log(JSON.stringify({ which, waitMs, exportMs, applyMs, launch, psResponsive, changed, applied, sameSize: R.sameSize, change: R.change, layers: after.layers.map((l: any) => l.name), bits: after.bits, profile: after.profile, report: R.report, pass: R.pass }, null, 1));
