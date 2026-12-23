// Tests the delayed-command safeguard on throwaway documents. Run: npx tsx safeguard.ts
import { execFile } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { APP, Blocked, Busy, Guard, Refused, q } from './guard.ts';
import { TRIALS, record } from './store.ts';

const dir = path.join(TRIALS, 'safeguard'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const g = new Guard();
const results: Record<string, { pass: boolean; detail: string }> = {};
const check = (name: string, pass: boolean, detail: string) => { results[name] = { pass, detail }; record('safeguard.jsonl', { name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, '-', detail); };

// Unguarded raw call, used only to simulate other activity in Photoshop.
const raw = (js: string, sec: number) => new Promise<string>((res) => execFile('/usr/bin/osascript', ['-e', `on run argv\n with timeout of ${sec} seconds\n tell application "${APP}" to do javascript (item 1 of argv)\n end timeout\nend run`, js], { timeout: (sec + 20) * 1000 }, (e, o) => res(e ? 'ERR' : o.trim())));

// Working test document, saved so its path is part of its identity; and a separate document used to keep Photoshop busy.
const work = path.join(dir, 'safeguard-test.psd');
const made = await g.act<{ id: number; busyId: number }>('make test documents', `
  var d = app.documents.add(UnitValue(1500,'px'), UnitValue(1000,'px'), 300, 'PB safeguard test', NewDocumentMode.RGB, DocumentFill.WHITE, 1, BitsPerChannelType.SIXTEEN);
  var o = new PhotoshopSaveOptions(); o.layers = true; d.saveAs(File(${q(work)}), o, false);
  var b = app.documents.add(UnitValue(3000,'px'), UnitValue(3000,'px'), 300, 'PB busy maker', NewDocumentMode.RGB, DocumentFill.WHITE, 1, BitsPerChannelType.SIXTEEN);
  b.activeLayer = b.layers[0]; b.activeLayer.applyAddNoise(50, NoiseDistribution.GAUSSIAN, false);
  app.activeDocument = d; return J({id: d.id, busyId: b.id});`, 120);
let state = (await g.probe(made.id)).doc!.state;
const layers = async () => (await g.probe(made.id)).doc!.layers;
/** Keeps Photoshop busy for roughly `sec` seconds, on the other document. Fire and forget. */
let perPass = 0;
async function calibrate() { const t = performance.now(); await raw(`var b=null; for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===${made.busyId}) b=app.documents[i]; app.activeDocument=b; b.activeLayer.applyMedianNoise(30); 'ok'`, 120); perPass = (performance.now() - t) / 1000; }
const keepBusy = (sec: number) => { const n = Math.max(1, Math.round(sec / perPass)); void raw(`var b=null; for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===${made.busyId}) b=app.documents[i]; app.activeDocument=b; for(var i=0;i<${n};i++) b.activeLayer.applyMedianNoise(30); 'ok'`, 600); return n * perPass; };
await calibrate();
console.log(`busy-maker: ${perPass.toFixed(2)} s per pass`);
const addLayer = (name: string) => `var l = d.artLayers.add(); l.name = ${q(name)}; R.layer = l.name;`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// T1: a normal edit is applied once and verified.
{ const r = await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T1 add layer', body: addLayer('T1'), verify: (s) => s.layers.includes('T1') ? null : 'layer missing' });
  state = r.step; check('T1 normal edit applied and verified', (await layers()).filter((l) => l === 'T1').length === 1, `step "${r.step}", ${r.ms} ms`); }

// T2: Photoshop becomes busy after the pre-edit probe; the edit times out, then expires inside Photoshop and does nothing.
{ let err: unknown = null; const before = await layers(); let busyFor = 0;
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T2 delayed', body: addLayer('T2'), timeoutSec: 8, testHookBeforeSend: async () => { busyFor = keepBusy(14); await sleep(400); } }); } catch (e) { err = e; }
  await sleep(Math.max(0, busyFor * 1000 - 8000) + 3000);
  const after = await layers(); const s = (await g.probe(made.id)).doc!.state;
  check('T2 delayed edit expires and never applies', err instanceof Refused && /NOT applied/.test(String((err as Error).message)) && !after.includes('T2') && after.length === before.length && s === state, `${(err as Error)?.message}; layers ${after.join(', ')}`); }

// T3: the edit itself outlasts the caller's wait but started before expiry; reconciliation finds it applied, exactly once.
{ let err: unknown = null;
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T3 slow edit', timeoutSec: 6, body: `var l = d.layers[d.layers.length-1].duplicate(); l.name = 'T3'; d.activeLayer = l; l.applyAddNoise(30, NoiseDistribution.GAUSSIAN, false); for (var i=0;i<${Math.ceil(9 / perPass) * 6};i++) l.applyMedianNoise(30);` }); } catch (e) { err = e; }
  const p = (await g.probe(made.id)).doc!; const n = p.layers.filter((l) => l === 'T3').length;
  check('T3 slow edit established as applied once', err instanceof Refused && /APPLIED/.test(String((err as Error).message)) && n === 1, `${(err as Error)?.message}; T3 layers: ${n}`);
  state = p.state; }

// T4: Photoshop stays busy through the reconciliation window: editing is blocked, then the outcome is established later.
{ let e1: unknown = null, e2: unknown = null, e3: unknown = null; let busyFor = 0;
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T4 delayed', body: addLayer('T4'), timeoutSec: 6, testHookBeforeSend: async () => { busyFor = keepBusy(28); await sleep(400); } }); } catch (e) { e1 = e; }
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T4 next', body: addLayer('T4b') }); } catch (e) { e2 = e; }
  await sleep(4000);
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T4 after', body: addLayer('T4c') }); } catch (e) { e3 = e; }
  const L = await layers();
  check('T4 editing blocked until outcome established', (e1 instanceof Blocked || e1 instanceof Refused) && (e2 instanceof Blocked) && !L.includes('T4') && !L.includes('T4b'),
    `first: ${(e1 as Error)?.constructor.name}: ${(e1 as Error)?.message?.slice(0, 90)} | next: ${(e2 as Error)?.constructor.name} | later: ${(e3 as Error)?.constructor.name}: ${(e3 as Error)?.message?.slice(0, 90)} | outstanding now: ${g.outstanding ? 'yes' : 'no'}`);
  // Wait for Photoshop to finish, let the guard establish the outcome, and confirm T4 never applied.
  while (g.outstanding) await g.reconcile();
  const L2 = await layers();
  check('T4b delayed edit finally established as not applied', !L2.includes('T4') && !L2.includes('T4b'), `layers ${L2.join(', ')}`);
  state = (await g.probe(made.id)).doc!.state; }

// T5: a change made outside PhotoBridge: the edit is refused and nothing changes.
{ await raw(`var d=null; for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===${made.id}) d=app.documents[i]; app.activeDocument=d; var l=d.artLayers.add(); l.name='Ted manual'; 'ok'`, 30);
  let err: unknown = null; const before = await layers();
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T5', body: addLayer('T5') }); } catch (e) { err = e; }
  check('T5 outside change detected, edit refused', err instanceof Refused && /outside PhotoBridge/.test((err as Error).message) && JSON.stringify(await layers()) === JSON.stringify(before), (err as Error)?.message ?? 'no error');
  state = (await g.probe(made.id)).doc!.state; }

// T6: wrong document identity (path) and a closed document are refused.
{ let e1: unknown = null, e2: unknown = null;
  try { await g.edit({ docId: made.id, docPath: '/tmp/other.psd', expectedState: state, label: 'T6a', body: addLayer('T6a') }); } catch (e) { e1 = e; }
  try { await g.edit({ docId: 999999, docPath: work, expectedState: state, label: 'T6b', body: addLayer('T6b') }); } catch (e) { e2 = e; }
  check('T6 identity checks refuse', e1 instanceof Refused && e2 instanceof Refused && !(await layers()).some((l) => l.startsWith('T6')), `${(e1 as Error)?.message} | ${(e2 as Error)?.message}`); }

// T7: one outstanding edit at a time.
{ const a = g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T7 first', body: `var l = d.layers[d.layers.length-1].duplicate(); l.name = 'T7a'; d.activeLayer = l; for (var i=0;i<${Math.ceil(4 / perPass) * 6};i++) l.applyMedianNoise(20);` });
  await sleep(300);
  let err: unknown = null; try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T7 second', body: addLayer('T7b') }); } catch (e) { err = e; }
  const r = await a; state = r.step;
  check('T7 second concurrent edit refused', err instanceof Blocked && !(await layers()).includes('T7b'), (err as Error)?.message ?? 'no error'); }

// T8: an edit that fails partway is undone and reported as failed.
{ let err: unknown = null; const before = await layers();
  try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'T8 failing', body: `${addLayer('T8')} throw new Error('forced failure');` }); } catch (e) { err = e; }
  const p = (await g.probe(made.id)).doc!;
  check('T8 partial edit undone', err instanceof Refused && /undone/.test((err as Error).message) && JSON.stringify(p.layers) === JSON.stringify(before) && p.state === state, (err as Error)?.message ?? 'no error'); }

// Clean up the throwaway documents (they belong to this test).
await g.act('close test documents', `var ids=[${made.id},${made.busyId}]; for (var k=0;k<ids.length;k++){ var d=docById(ids[k]); if(d) d.close(SaveOptions.DONOTSAVECHANGES); } return J(app.documents.length);`, 120);
const all = Object.values(results); console.log(`${all.filter((r) => r.pass).length} of ${all.length} passed`);
