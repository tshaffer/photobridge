// Safety tests that need no one at the Mac: E3 (PSD export timing) and E4 (timeout and mid-edit error).
// E6 (Beta running) is in e6.ts; E5 (busy states) runs with Ted.
import { copyFileSync, chmodSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, openDocs, jsx, runJsx, q } from "./ps.ts";
import { checkFingerprints, checkTedDocs, save, SOURCE, exportFrom, closeDoc } from "./cr.ts";

const ted = await openDocs();
checkFingerprints();
const results: any = {};
const work = join(ROOT, "work", "safety"); mkdirSync(work, { recursive: true });
const out = join(ROOT, "out", "safety"); mkdirSync(out, { recursive: true });
const which = process.argv[2] ?? "all";

async function openCopy(name: string) {
  const p = join(work, name); copyFileSync(join(SOURCE, name), p); chmodSync(p, 0o644);
  const t0 = performance.now();
  const info = await jsx(`app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(p)})); return J(docInfo(d));`, 600);
  return { path: p, info, openMs: Math.round(performance.now() - t0) };
}

// ---- E3: full-resolution views from a 163 MB and a 316 MB PSD, 3 runs each ----
if (which === "all" || which === "e3") {
  results.e3 = [];
  for (const name of ["DSC02703.psd", "DSC02589-Modern-Enhancement.psd"]) {
    for (let run = 0; run < 3; run++) {
      const d = await openCopy(name);
      const t0 = performance.now();
      const dims = await exportFrom(d.info.id, [
        { kind: "whole", long: 2000, path: join(out, `e3-${run}-whole.jpg`), format: "jpg", quality: 10 },
        { kind: "region", x: 1000, y: 1000, w: 1200, h: 1200, path: join(out, `e3-${run}-region.jpg`), format: "jpg", quality: 10 },
      ]);
      const viewMs = Math.round(performance.now() - t0);
      const t1 = performance.now(); await closeDoc(d.info.id); const closeMs = Math.round(performance.now() - t1);
      const r = { name, mb: Math.round(statSync(d.path).size / 1e6), run, info: d.info, openMs: d.openMs, viewMs, closeMs, dims };
      results.e3.push(r); log("e3", r); console.log("E3", JSON.stringify({ name, run, openMs: d.openMs, viewMs, closeMs }));
      await checkTedDocs(ted);
    }
  }
}

// ---- E4: forced timeout, then a mid-edit error ----
if (which === "all" || which === "e4") {
  const d = await openCopy("DSC02703.psd");
  const id = d.info.id;
  const state = () => jsx(`var d = docById(${id}); var h = []; for (var i=0;i<d.historyStates.length;i++) h.push(d.historyStates[i].name);
     var L = []; for (var i=0;i<d.layers.length;i++) L.push(d.layers[i].name);
     return J({history: h, current: d.activeHistoryState.name, layers: L});`);
  const s0 = await state();

  // Timeout: an edit that takes longer than the caller waits. Each edit is one named history step.
  const editA = "PB edit A " + Date.now();
  const tA = performance.now();
  let timedOut = false;
  try {
    await runJsx(`app.activeDocument = docById(${id});
      docById(${id}).suspendHistory(${q(editA)}, "var l = app.activeDocument.layers[0].duplicate(); l.name = 'PB test layer A'; app.activeDocument.activeLayer = l; for (var i=0;i<4;i++) l.applyMedianNoise(40);");
      return J(true);`, 2);
  } catch (e) { timedOut = true; }
  const callerGaveUpMs = Math.round(performance.now() - tA);
  // Recovery: wait until Photoshop answers, then read the actual state. Never repeat the edit blindly.
  let s1: any; const tW = performance.now();
  for (;;) { try { s1 = await state(); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const recoveredMs = Math.round(performance.now() - tW);
  const appliedOnce = s1.history.filter((h: string) => h === editA).length === 1 && s1.layers.filter((l: string) => l === "PB test layer A").length === 1;

  // Mid-edit error: the edit adds a layer, then fails. Does the history step roll back? If not, revert to the checkpoint.
  const editB = "PB edit B " + Date.now();
  const checkpoint = s1.history.length - 1;
  const errB = await runJsx(`app.activeDocument = docById(${id});
     try { docById(${id}).suspendHistory(${q(editB)}, "var l = app.activeDocument.artLayers.add(); l.name = 'PB test layer B'; throw new Error('forced failure');"); return J({threw: false}); }
     catch (e) { return J({threw: true, message: String(e)}); }`);
  const s2 = await state();
  const partial = s2.layers.includes("PB test layer B");
  let reverted = false;
  if (partial) {
    await jsx(`var d = docById(${id}); d.activeHistoryState = d.historyStates[${checkpoint}]; return J(true);`);
    reverted = true;
  }
  const s3 = await state();
  // Undo edit A too, back to the opening state, and confirm the user's layers are as they started.
  await jsx(`var d = docById(${id}); d.activeHistoryState = d.historyStates[0]; return J(true);`);
  const s4 = await state();
  await closeDoc(id);
  results.e4 = {
    s0, timeout: { timedOut, callerGaveUpMs, recoveredMs, appliedOnce, after: s1 },
    error: { result: JSON.parse(errB), partialAfterError: partial, reverted, after: s3 },
    final: s4, userLayersUnchanged: JSON.stringify(s4.layers) === JSON.stringify(s0.layers),
  };
  log("e4", results.e4); console.log("E4", JSON.stringify(results.e4, null, 1));
  await checkTedDocs(ted);
}

checkFingerprints();
save(join(ROOT, "log", `safety-${which}.json`), results);
