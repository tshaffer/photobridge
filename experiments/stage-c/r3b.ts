// R3b: Camera Raw Filter on a Smart Object, and the ARW opened as a Smart Object. Run with Ted present:
// if Camera Raw's window opens, Ted cancels it and the step is recorded as needing the window.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, openDocs, jsx, q } from "./ps.ts";
import { prepare, render, exportFrom, measure, checkFingerprints, checkTedDocs, save, setAttr, sha } from "./cr.ts";

const out = join(ROOT, "out", "r3b"); mkdirSync(out, { recursive: true });
const ted = await openDocs();
checkFingerprints();
const R: any = {};
const step = async (name: string, fn: () => Promise<any>) => {
  const t0 = performance.now();
  try { const v = await fn(); R[name] = { ok: true, ms: Math.round(performance.now() - t0), ...(v ?? {}) }; }
  catch (e: any) { R[name] = { ok: false, ms: Math.round(performance.now() - t0), error: String(e.message ?? e).slice(0, 400) }; }
  console.log(name, JSON.stringify(R[name])); log("r3b", { name, ...R[name] });
};
const AM = `var s = function(x){ return stringIDToTypeID(x); }, c = function(x){ return charIDToTypeID(x); };
function smartFilterCount(){ var r = new ActionReference(); r.putEnumerated(c('Lyr '), c('Ordn'), c('Trgt'));
  var d = executeActionGet(r); if (!d.hasKey(s('smartObject'))) return -1; var so = d.getObjectValue(s('smartObject'));
  if (!so.hasKey(s('filterFX'))) return 0; return so.getList(s('filterFX')).count; }
function crFilter(ev){ var d = new ActionDescriptor(); d.putString(c('CMod'), 'Filter');
  d.putEnumerated(c('Sett'), c('Sett'), c('Cst ')); d.putDouble(c('Ex12'), ev); executeAction(s('Adobe Camera Raw Filter'), d, DialogModes.NO); }`;
const mean = async (id: number, name: string) => { const p = join(out, `${name}.tif`); await exportFrom(id, [{ kind: "whole", long: 800, path: p, format: "tif8" }]); return (await measure(p)).meanL; };

// Part 1: the Camera Raw Filter on a Smart Object layer of the rendered photo.
const w = prepare("r3b");
const rr = await render(w.arw, [], { keepOpen: true });
const id = rr.info.id;
let L0 = 0;
await step("baseline", async () => ({ meanL: (L0 = await mean(id, "base")) }));
await step("convertToSmartObject", () => jsx(`${AM} app.activeDocument = docById(${id}); executeAction(s('newPlacedLayer'), undefined, DialogModes.NO); return J({filters: smartFilterCount()});`, 120));
await step("filterPlus05", async () => { const r = await jsx(`${AM} app.activeDocument = docById(${id}); crFilter(0.5); return J({filters: smartFilterCount()});`, 120); return { ...r, meanL: await mean(id, "plus05") }; });
await step("filterAgainMinus05", async () => { const r = await jsx(`${AM} app.activeDocument = docById(${id}); crFilter(-0.5); return J({filters: smartFilterCount()});`, 120); return { ...r, meanL: await mean(id, "minus05") }; });
const psd = join(out, "r3b-smartfilter.psd");
await step("saveReopen", async () => {
  await jsx(`var d = docById(${id}); var o = new PhotoshopSaveOptions(); o.layers = true; d.saveAs(File(${q(psd)}), o, true); d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 300);
  return jsx(`${AM} app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(psd)})); app.activeDocument = d; var n = smartFilterCount(); var i = d.id; d.close(SaveOptions.DONOTSAVECHANGES); return J({filtersAfterReopen: n});`, 300);
});

// Part 2: the ARW opened as a Smart Object, then (a) contents replaced after a sidecar change, (b) edit contents.
let sid = 0;
await step("openArwAsSmartObject", async () => {
  const r = await jsx(`${AM} app.displayDialogs = DialogModes.NO; var d = new ActionDescriptor(); d.putPath(c('null'), File(${q(w.arw)})); d.putBoolean(s('smartObject'), true);
    executeAction(c('Opn '), d, DialogModes.NO); var doc = app.activeDocument; var i = docInfo(doc); i.filters = smartFilterCount(); return J(i);`, 120);
  sid = r.id; return { ...r, meanL: await mean(sid, "so-base") };
});
const original = readFileSync(w.xmp, "utf8");
await step("replaceContentsAfterSidecarChange", async () => {
  writeFileSync(w.xmp, setAttr(original, "crs:Exposure2012", "+0.50"));
  await jsx(`${AM} app.activeDocument = docById(${sid}); var d = new ActionDescriptor(); d.putPath(c('null'), File(${q(w.arw)}));
    executeAction(s('placedLayerReplaceContents'), d, DialogModes.NO); return J(true);`, 120);
  return { meanL: await mean(sid, "so-replaced") };
});
writeFileSync(w.xmp, original);
await step("editContentsNoDialog", () => jsx(`${AM} app.activeDocument = docById(${sid}); executeAction(s('placedLayerEditContents'), undefined, DialogModes.NO);
  return J({docsAfter: app.documents.length});`, 90));
await step("cleanup", () => jsx(`var n = 0; for (var i = app.documents.length - 1; i >= 0; i--) { var d = app.documents[i]; if (d.id === ${sid} || d.id === ${id}) { d.close(SaveOptions.DONOTSAVECHANGES); n++; } } return J({closed: n, remaining: app.documents.length});`));

R.arwUnchanged = sha(w.arw) === sha(join(ROOT, "source", "DSC02703.ARW"));
checkFingerprints(); await checkTedDocs(ted);
save(join(ROOT, "log", "r3b-results.json"), R);
