// Ted compares in Photoshop by hiding layers or stepping back in history. Checks, on a rehearsal copy through the
// MCP tools, that PhotoBridge refuses previews, exports, adoption and edits while he does, and loses no steps.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startService } from './service.ts';
import { TRIALS } from './store.ts';
const live = JSON.parse(readFileSync(path.join(TRIALS, 'active.json'), 'utf-8')).session;
const name = `rehearsal-cmp-${Date.now() % 100000}`;
execFileSync('npx', ['tsx', 'setup.ts', name, '--arw', path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW'), '--sidecar', path.join(TRIALS, 'inputs/DSC02703.slidescan.xmp')], { stdio: 'inherit' });
const ps = (js: string) => execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(js)}`], { encoding: 'utf-8' }).trim();
let pass = 0, fail = 0; const check = (label: string, ok: boolean, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${info ? `  (${info.slice(0, 160)})` : ''}`); };
let psd = '';
try {
  const { server, url } = await startService({ port: 8796, signin: false });
  const c = new Client({ name: 'compare-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
  const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, imgs: r.content.filter((x: any) => x.type === 'image').length }; };
  const st = await call('start_photoshop_editing'); check('start Photoshop editing', !st.err, st.err ? st.t : '');
  psd = JSON.parse(readFileSync(path.join(TRIALS, name, 'state.json'), 'utf-8')).ps.path;
  const D = `var d=null; for (var i=0;i<app.documents.length;i++){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) d = app.documents[i]; } catch(e){} } app.activeDocument = d;`;
  check('make mask', !(await call('make_mask', { name: 'Faces', ellipses: [{ x: 36, y: 38, w: 27, h: 24 }] })).err);
  check('local adjustment', !(await call('local_adjustment', { name: 'Face tone', mask: 'Faces', brightness: 14 })).err);
  const hist0 = ps(`${D} d.historyStates.length`);

  ps(`${D} d.layers[0].visible = false; d.layers[0].name`);
  let r = await call('preview_whole'); check('hidden layer: preview refused', r.err && /hidden/.test(r.t), r.t);
  r = await call('save_and_export'); check('hidden layer: save and export refused', r.err && /hidden/.test(r.t), r.t);
  ps(`${D} d.layers[0].visible = true; 1`);
  r = await call('preview_whole'); check('layer shown again: preview works', !r.err && r.imgs === 1, r.err ? r.t : '');
  check('hiding and showing a layer left the history alone', ps(`${D} d.historyStates.length`) === hist0);

  // As Ted does it: Photoshop's own command, which records "Layer Visibility" steps (the script changes above do not).
  const toggle = () => ps(`${D} d.activeLayer = d.layers[0]; app.runMenuItem(stringIDToTypeID('hideLayers')); d.layers[0].visible + '|' + d.activeHistoryState.name`);
  const manual = () => { try { return readFileSync(path.join(TRIALS, 'log/manual.jsonl'), 'utf-8').split('\n').filter((l) => l.includes(`"${name}"`)).length; } catch { return 0; } };
  const at0 = ps(`${D} d.activeHistoryState.name`);
  let v = toggle(); check('hidden as Ted does it: a history step is recorded', v === 'false|Layer Visibility', v);
  r = await call('compare_before_after', { before: 'photoshop_start' }); check('hidden as Ted does it: comparison refused, names the layer', r.err && /hidden/.test(r.t), r.t);
  v = toggle(); check('shown again as Ted does it', v === 'true|Layer Visibility', v);
  r = await call('compare_before_after', { before: 'photoshop_start' }); check('shown again: comparison works without adoption', !r.err && r.imgs === 2, r.err ? r.t : '');
  check('comparison gives both file paths', /before\/photoshop-start\.tif/.test(r.t) && /before\/current\.tif/.test(r.t), r.t.slice(0, 300));
  check('back on the last PhotoBridge step, not counted as a manual edit', ps(`${D} d.activeHistoryState.name`) === at0 && manual() === 0);
  toggle(); toggle(); r = await call('local_adjustment', { name: 'After toggling', mask: 'Faces', brightness: 4 }); check('toggled twice: the next edit works', !r.err, r.err ? r.t : '');
  toggle(); toggle(); r = await call('undo'); check('toggled twice: undo still undoes the PhotoBridge edit', !r.err && /After toggling/.test(r.t), r.t);
  toggle(); toggle(); ps(`${D} d.artLayers.add(); 1`); r = await call('preview_whole'); check('visibility steps plus a real change: still asks for adoption', r.err && /adopt_outside_changes/.test(r.t), r.t);
  r = await call('adopt_outside_changes'); check('the real change is adopted and counted', !r.err && manual() === 1, r.t);

  ps(`${D} d.artLayers.add(); d.artLayers.add(); 1`); // two outside steps, both named "New Layer"
  r = await call('preview_whole'); check('outside change: preview asks for adoption', r.err && /adopt_outside_changes/.test(r.t), r.t);
  r = await call('adopt_outside_changes'); check('outside change adopted', !r.err, r.t);
  const n = Number(ps(`${D} d.historyStates.length`));
  ps(`${D} d.activeHistoryState = d.historyStates[d.historyStates.length - 2]; d.activeHistoryState.name`); // same name as the latest
  r = await call('preview_whole'); check('stepped back: preview refused', r.err && /earlier history step/.test(r.t), r.t);
  r = await call('adopt_outside_changes'); check('stepped back: adoption refused', r.err && /will not adopt/.test(r.t), r.t);
  r = await call('local_adjustment', { name: 'Face tone 2', mask: 'Faces', brightness: 5 }); check('stepped back (same step name): edit refused', r.err && /history step/.test(r.t), r.t);
  check('stepped back: no later step lost', Number(ps(`${D} d.historyStates.length`)) === n);
  ps(`${D} d.activeHistoryState = d.historyStates[d.historyStates.length - 1]; 1`);
  r = await call('preview_whole'); check('back on the latest step: preview works', !r.err, r.err ? r.t : '');
  r = await call('local_adjustment', { name: 'Face tone 2', mask: 'Faces', brightness: 5 }); check('back on the latest step: edit works', !r.err, r.err ? r.t : '');
  await c.close(); server.closeAllConnections(); server.close();
} finally {
  writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: live }));
  if (psd) try { ps(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`); } catch {}
  console.log(`${pass} passed, ${fail} failed. Rehearsal document closed; active session restored to ${live}.`);
}
