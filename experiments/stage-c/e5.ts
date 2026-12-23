// E5: Photoshop busy (a modal dialog, the Camera Raw window, a running filter).
// PhotoBridge's rule under test: probe with a short read-only call; if it does not answer, report "busy" and send no edit.
// The test also sends one edit anyway, to see whether a timed-out command runs later (it did in R3b).
// Usage: npx tsx e5.ts open | probe <label> | check <label> | filter | close
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, log, jsx, runJsx, q, openDocs } from "./ps.ts";
import { prepare, render, checkFingerprints, save } from "./cr.ts";

const STATE = join(ROOT, "log", "e5-state.json");
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const [cmd, label] = process.argv.slice(2);
const timed = async (fn: () => Promise<any>) => { const t = performance.now(); try { return { ok: true, v: await fn(), ms: Math.round(performance.now() - t) }; } catch (e: any) { return { ok: false, err: String(e.message ?? e).slice(-160), ms: Math.round(performance.now() - t) }; } };
const layerNames = () => jsx<string[]>(`var d = docById(${st.id}); var L = []; for (var i=0;i<d.layers.length;i++) L.push(d.layers[i].name); return J(L);`, 20);

if (cmd === "open") {
  checkFingerprints();
  const w = prepare("e5");
  const r = await render(w.arw, [], { keepOpen: true });
  await jsx(`var d = docById(${r.info.id}); d.layers[0].name = 'PB E5 test'; return J(true);`);
  st.id = r.info.id; st.results = {}; writeFileSync(STATE, JSON.stringify(st));
  console.log("opened", r.info.id, JSON.stringify(await openDocs()));
}
if (cmd === "probe") {
  // 1. The probe PhotoBridge would use before any edit: read-only, 5 s limit.
  const probe = await timed(() => runJsx(`return String(app.documents.length);`, 5));
  // 2. An edit sent anyway (5 s limit), harmless: add a layer with a known name.
  const edit = await timed(() => runJsx(`var d = docById(${st.id}); app.activeDocument = d; var l = d.artLayers.add(); l.name = 'PB late edit ${label}'; return 'ok';`, 5));
  st.results[label] = { probe, edit }; writeFileSync(STATE, JSON.stringify(st));
  console.log(label, JSON.stringify({ probe, edit }));
}
if (cmd === "check") {
  // After Ted has closed the window: did the edit sent while busy run later?
  const names = await layerNames();
  const late = names.includes(`PB late edit ${label}`);
  st.results[label].lateEditApplied = late; st.results[label].layersAfter = names;
  // Remove the test layer so the next case starts clean.
  if (late) await jsx(`var d = docById(${st.id}); for (var i = d.layers.length - 1; i >= 0; i--) if (d.layers[i].name.indexOf('PB late edit') === 0) d.layers[i].remove(); return J(true);`);
  writeFileSync(STATE, JSON.stringify(st));
  console.log(label, JSON.stringify(st.results[label]));
}
if (cmd === "filter") {
  // A long filter started by script, then the same probe and edit while it runs.
  const long = runJsx(`var d = docById(${st.id}); app.activeDocument = d; var l = d.layers[d.layers.length-1].duplicate(); l.name = 'PB long filter'; d.activeLayer = l; for (var i=0;i<6;i++) l.applyMedianNoise(40); return 'done';`, 300);
  await new Promise((r) => setTimeout(r, 1500));
  const probe = await timed(() => runJsx(`return String(app.documents.length);`, 5));
  const edit = await timed(() => runJsx(`var d = docById(${st.id}); var l = d.artLayers.add(); l.name = 'PB late edit filter'; return 'ok';`, 5));
  const t = performance.now(); await long.catch(() => null); const filterRemainingMs = Math.round(performance.now() - t);
  await new Promise((r) => setTimeout(r, 2000));
  const names = await layerNames();
  st.results.filter = { probe, edit, filterRemainingMs, lateEditApplied: names.includes("PB late edit filter"), layersAfter: names };
  await jsx(`var d = docById(${st.id}); for (var i = d.layers.length - 1; i >= 0; i--) if (d.layers[i].name.indexOf('PB') === 0 && d.layers[i].name !== 'PB E5 test') d.layers[i].remove(); return J(true);`);
  writeFileSync(STATE, JSON.stringify(st));
  console.log("filter", JSON.stringify(st.results.filter));
}
if (cmd === "close") {
  await jsx(`closeId(${st.id}); return J(true);`);
  checkFingerprints();
  log("e5", st.results); save(join(ROOT, "log", "e5-results.json"), st.results);
  console.log("closed", JSON.stringify(await openDocs()));
}
