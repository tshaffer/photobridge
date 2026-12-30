// Tests batches (start_batch, batch_next) through the service's own tools, on a disposable tree in ~/PhotoBridgeTrials/batch-tests
// (replaced on each run). Uses Photoshop, Preview and, for two slides, DustMagic's automatic mode:   npx tsx batch-test.ts
// Closes only its own documents. Real sessions and ShMedia are only read.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(HOME, 'PhotoBridgeTrials/batch-tests');
process.env.PB_IMPORT_WAIT_MS ??= '0'; // no Tedography runs here: imports are imitated
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(path.join(HOME, 'PhotoBridgeTrials/batch-tests'), { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${!ok && info !== '' ? `  (${String(info).slice(0, 1200)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); if (existsSync(from)) { copyFileSync(from, f); chmodSync(f, 0o644); } else writeFileSync(f, from); };
const { Session, sha } = await import('./session.ts');
const realBefore = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
// Three slides with the same pixels, and one photo.
const xmp = new Session(path.join(REAL, 'dsc06763-d9/state.json')).s.slideScanXml, SL = ['DSC00011', 'DSC00012', 'DSC00013'], W = 'IMG_7171__tdg0f1023d0';
for (const n of SL) { put(J(`Slides/Scans/TB/${n}.ARW`), path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'));
  for (const f of [`Library/TB/${n}.ARW`, `Hand Edits/TB/work/${n}.ARW`]) put(J('Slides', f), J(`Slides/Scans/TB/${n}.ARW`)); put(J(`Slides/Hand Edits/TB/work/${n}.xmp`), xmp); }
put(J('Media/Trip/IMG_7171.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC')); put(J(`Edit/Active Edits/${W}.HEIC`), J('Media/Trip/IMG_7171.HEIC')); mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
put(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [{ sourceAssetId: 'a1', originalFilename: 'IMG_7171.HEIC', originalBasename: 'IMG_7171', note: 'faces too dark', exportedFilename: `${W}.HEIC` }] }));

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 'batch-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 180000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, images: r.content.filter((x: any) => x.type === 'image').length }; };
const batch = () => JSON.parse(readFileSync(path.join(T, 'batch.json'), 'utf-8')), stage = (n: string) => batch().pictures.find((p: any) => p.name.endsWith(n)).stage;
const active = () => JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session as string, st = (n = active()) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const askPreviews = () => Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(BASE + '/')})===0; } catch(e){ return false; } }).length`], { encoding: 'utf-8' }));
/** Preview quits by itself when its last window closes in the background, and answers -1708 meanwhile: ask again. */
const previews = () => { for (let i = 0; ; i++) try { return askPreviews(); } catch (e) { if (i === 4) throw e; execFileSync('/bin/sleep', ['1']); } };
// Windows a run that stopped early left open: only files of this test's own tree.
execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(BASE + '/')})===0; } catch(e){ return false; } }).forEach(function(d){ d.close({ saving: 'no' }); })`]);
check('no Preview windows of an earlier run', previews() === 0);
const { Guard } = await import('./guard.ts'); const g = new Guard();
const docs = () => g.read<string[]>(`var a=[]; for (var i=0;i<app.documents.length;i++){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(BASE)})===0) a.push(p); } return J(a);`);
const next = (current: string, ted: boolean, more: object = {}) => call('batch_next', { current, ted_is_here: ted, ...more });
const delivered = () => readdirSync(J('Slides/Hand Edits/TB')).filter((n) => n.endsWith('.jpg')).length;
try {
  // ---- Starting; the first slide's color with Ted ----
  let r = await next('none', true); check('batch_next with no batch: refused', r.err && /no batch/.test(r.t), r.t);
  r = await call('start_batch', { pictures: ['DSC00011', 'TB/DSC00012', 'DSC00013', 'IMG_7171', 'IMG_9999', 'DSC00012'] });
  check('start_batch: four pictures, the unknown one named, no duplicate, the first slide handed out as a color check', !r.err && /Batch of 4/.test(r.t) && /NOT in the batch, tell Ted: IMG_9999/.test(r.t) && /NEXT: TB\/DSC00011/.test(r.t) && /COLOR CHECK/.test(r.t), r.t);
  const s1 = active();
  r = await next('done', false); check('the color check can\'t be skipped: refused until Ted was shown it', r.err && /show it to Ted first/.test(r.t), r.t);
  await call('raw_set_settings', { exposure: 0.2, preview_long_edge: 700 });
  r = await call('compare_before_after', { long_edge: 700, open_in_preview: true }); check('the color check opens in Preview', !r.err && previews() === 2, r.t);
  r = await call('waiting_for_ted', { kind: 'approval', about: 'color' }); check('… and waits for Ted', !r.err, r.t);
  // ---- Without Ted: the other slides' color, then the photo complete ----
  r = await next('done', false, { guidance: 'keep the violet cast' });
  check('color approved: put away, Preview closed, second slide handed out with what Ted said', !r.err && /NEXT: TB\/DSC00012/.test(r.t) && /"keep the violet cast"/.test(r.t) && /WITHOUT TED: set its color/.test(r.t) && previews() === 0 && !!st(s1).setAside && batch().pictures[0].colorApproved, r.t);
  const s2 = active();
  check('the Mac is kept awake', /caffeinate -i -t 1800/.test(execFileSync('/bin/ps', ['-axo', 'ppid,command'], { encoding: 'utf-8' }).split('\n').filter((l) => l.trim().startsWith(`${process.pid} `)).join()));
  r = await call('compare_before_after', { long_edge: 700, open_in_preview: true }); check('without Ted nothing opens on his screen', !r.err && previews() === 0 && !/Opened in Preview/.test(r.t), r.t);
  for (const [n, a] of [['waiting_for_ted', { kind: 'question', about: 'x' }], ['deliver', { approval_code: 'AAAA' }], ['close_without_delivery', { outcome: 'no_edit', reason: 'x' }]] as const) { r = await call(n, a); check(`without Ted: ${n} refused, pointing to batch_next`, r.err && /needs Ted[\s\S]*batch_next/.test(r.t), r.t); }
  r = await next('none', true); check('batch_next "none" while a picture is open: refused', r.err && /still open in the batch/.test(r.t), r.t);
  await call('raw_set_settings', { exposure: 0.1, preview_long_edge: 700 });
  r = await next('done', false, { note: 'the crop is a guess' }); check('third slide', !r.err && /NEXT: TB\/DSC00013/.test(r.t), r.t);
  const s3 = active();
  r = await next('problem', false, { note: 'badly out of focus' }); check('a problem is noted and passed over; the photo comes next, to be edited completely', !r.err && /NEXT: IMG_7171/.test(r.t) && /edit the whole photo/.test(r.t) && /faces too dark/.test(r.t) && stage('DSC00013') === 'problem', r.t);
  const p1 = active();
  await call('raw_set_settings', { exposure: 0.2, preview_long_edge: 700 });
  r = await next('done', false); check('the photo is not done before request_delivery', r.err && /call request_delivery first/.test(r.t), r.t);
  await call('start_photoshop_editing'); await call('local_adjustment', { name: 'Lift', brightness: 5 });
  r = await call('request_delivery'); const secret = st().pending?.code;
  check('request_delivery without Ted: prepared, but no code told and nothing opened', !r.err && !!secret && !r.t.includes(secret) && !/APPROVAL CODE/.test(r.t) && r.images >= 2 && previews() === 0, r.t);
  r = await call('session_status'); check('session_status doesn\'t tell the code either', !r.t.includes(secret) && /Ted has not seen it yet/.test(r.t), r.t.slice(0, 400));
  const psdSha = sha(st().ps.path);
  r = await next('done', false); check('nothing left without Ted: told to stop, with the list and the notes', !r.err && /STOP HERE/.test(r.t) && /3 ready for Ted, 0 for ChatGPT/.test(r.t) && /the crop is a guess/.test(r.t) && /DSC00013 \(slide\): PROBLEM\. Note: badly out of focus/.test(r.t), r.t);
  check('the finished photo is put away with its PSD unchanged, closed in Photoshop', sha(st(p1).ps.path) === psdSha && st(p1).pending.held && (await docs()).length === 0, (await docs()).join());
  check('nothing was delivered', delivered() === 0 && readdirSync(J('Edit/Exported TIFFs')).length === 0);
  r = await call('list_waiting'); check('list_waiting shows the batch', /Batch of 4/.test(r.t) && /ted_is_here true/.test(r.t), r.t);
  r = await call('start_batch', { pictures: ['DSC00011', 'DSC00012'] }); check('a second batch while one is unfinished: refused', r.err && /earlier batch is not finished/.test(r.t), r.t);
  // ---- With Ted: each picture completed before the next, in his order ----
  const replace = (n: string) => { const f = st().delivered.files.find((x: any) => x.role === 'finished JPEG'); put(J('Slides/Library/TB/.tedography-display', `${n}__${f.sha.slice(0, 12)}.jpg`), f.path); }; // what Replace does …
  const earlier = (n: string) => put(J('Slides/Library/Trash/TB/.tedography-display', `${n}__000000000000.jpg`), st().delivered.files.find((x: any) => x.role === 'finished JPEG').path); // … and the display it moves to Trash
  r = await next('none', true); check('Ted is back: the first slide, straight to DustMagic (its color is approved, so no review)', !r.err && /NEXT: TB\/DSC00011/.test(r.t) && /approved its color already, so skip that review/.test(r.t) && /COMPLETE THIS PICTURE BEFORE THE NEXT/.test(r.t) && active() === s1 && previews() === 0, r.t);
  await call('start_photoshop_editing'); r = await call('dustmagic_start', { mode: 'auto' }); check('DustMagic starts (Ted is here)', !r.err, r.t);
  r = await next('later', true); check('not put off while DustMagic is open', r.err && /DustMagic is open/.test(r.t) && active() === s1, r.t);
  for (let i = 0; i < 4; i++) { r = await call('dustmagic_finish', { wait_seconds: 40 }); if (!/still open/.test(r.t)) break; } check('after DustMagic: told to complete this slide now', !r.err && /DustMagic returned/.test(r.t) && /complete this slide now, before the next one/.test(r.t), r.t);
  r = await next('done', true); check('going on after DustMagic: refused, with what is left to do', r.err && /each picture is completed before the next/.test(r.t) && /request_delivery/.test(r.t) && active() === s1 && !st(s1).setAside, r.t);
  r = await call('local_adjustment', { name: 'Lift', brightness: 4 }); check('the last corrections', !r.err, r.t);
  r = await call('request_delivery'); let code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('the finished picture in Preview, with its code', !r.err && !!code && /Opened in Preview/.test(r.t) && previews() >= 2, r.t);
  r = await next('done', true); check('going on before delivery: refused', r.err && /not delivered yet/.test(r.t), r.t);
  r = await call('local_adjustment', { name: 'More', brightness: 5 }); r = await call('deliver', { approval_code: code! }); check('Ted wants a change: the old code no longer delivers', r.err && /changed after the approval code/.test(r.t), r.t);
  r = await call('request_delivery'); code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; r = await call('deliver', { approval_code: code! }); check('the new code delivers; ChatGPT is told to wait for Replace', !r.err && delivered() === 1 && previews() === 0 && /Batch: when Ted says that is done, call check_import/.test(r.t), r.t);
  r = await next('done', true); check('going on before the check in Tedography: refused', r.err && /has not been checked/.test(r.t) && active() === s1, r.t);
  r = await call('check_import'); check('not replaced yet: no word of going on', /NOT IMPORTED YET/.test(r.t) && !/this picture is complete/.test(r.t), r.t);
  replace('DSC00011'); r = await call('check_import'); check('replaced, but no earlier display for Restore: questioned, no word of going on', /: AMBIGUOUS\./.test(r.t) && !/this picture is complete/.test(r.t), r.t);
  r = await next('done', true); check('… and going on is Ted\'s decision', r.err && /did not verify it \(ambiguous\)/.test(r.t) && active() === s1, r.t);
  earlier('DSC00011'); r = await call('check_import'); check('replaced: verified, and on to the next', /: VERIFIED\./.test(r.t) && /this picture is complete/.test(r.t), r.t);
  r = await next('done', true); check('the second slide is shown in Preview, for its color', !r.err && /NEXT: TB\/DSC00012/.test(r.t) && /Your note from earlier: the crop is a guess/.test(r.t) && previews() >= 2 && r.images >= 2 && active() === s2, r.t);
  r = await call('raw_set_settings', { exposure: 0.15, preview_long_edge: 700 }); check('Ted can still ask for a color change', !r.err, r.t);
  await call('start_photoshop_editing'); check('approving the color closes the comparison', previews() === 0);
  r = await call('request_delivery'); const kept = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('no DustMagic wanted: finished straight away', !r.err && !!kept, r.t);
  r = await next('later', true); check('put off when finished: kept with its code, and the photo\'s final approval comes', !r.err && /NEXT: IMG_7171/.test(r.t) && new RegExp(`APPROVAL CODE: ${secret}`).test(r.t) && previews() >= 2 && active() === p1 && st(s2).pending?.held && st(s2).pending.code === kept, r.t);
  r = await call('deliver', { approval_code: secret }); check('photo delivered with the code issued while he was away', !r.err && readdirSync(J('Edit/Exported TIFFs')).length === 1, r.t);
  check('… not imported, so the next picture is not opened, and it says so', /NOT IMPORTED YET/.test(r.t) && /THE BATCH WAITS HERE/.test(r.t) && !/NEXT:/.test(r.t) && active() === p1, r.t);
  r = await next('later', true); check('Ted goes on without importing: allowed when he asks; only the put-off slide is left, and the photo is listed as not checked', !r.err && /Only pictures Ted put off are left \(TB\/DSC00012\)/.test(r.t) && /Delivered but not checked in Tedography: IMG_7171/.test(r.t), r.t);
  r = await next('none', true); check('the put-off slide comes again, finished, with the same code', !r.err && /NEXT: TB\/DSC00012/.test(r.t) && r.t.includes(`APPROVAL CODE: ${kept}`) && previews() >= 2, r.t);
  r = await call('deliver', { approval_code: kept! }); check('… and is delivered', !r.err && delivered() === 2, r.t);
  replace('DSC00012'); earlier('DSC00012'); r = await call('check_import'); check('… and verified', /: VERIFIED\./.test(r.t), r.t);
  r = await next('done', true); check('the batch is finished: the unchecked photo and the problem picture are named', !r.err && /The batch is finished/.test(r.t) && /not checked in Tedography: IMG_7171/.test(r.t) && /DSC00013 \(slide\): PROBLEM/.test(r.t), r.t);
  // A slide of a batch begun with the earlier order (finished without Ted, after DustMagic) is taken up with him instead.
  { const { loadBatch } = await import('./batch.ts'); const b = batch(); b.pictures.find((p: any) => p.name.endsWith('13')).stage = 'finish'; writeFileSync(path.join(T, 'batch.json'), JSON.stringify(b));
    check('a batch begun before this change goes on in the new order', loadBatch()!.pictures.find((p) => p.name.endsWith('13'))!.stage === 'review'); }
  check('Photoshop and Preview hold nothing of it', (await docs()).length === 0 && previews() === 0);
  r = await call('start_editing', { name: 'DSC00013' }); check('the problem picture can be worked on by name', !r.err && active() === s3, r.t);
  r = await call('waiting_for_ted', { kind: 'question', about: 'x' }); check('… with Ted, so nothing is held back', !r.err, r.t);
  await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' });
  check('the originals are unchanged', SL.every((n) => sha(J(`Slides/Scans/TB/${n}.ARW`)) === sha(path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'))));
} catch (e) { check('no unexpected error', false, (e as Error).stack); }
check('the real active.json is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realBefore);
const { stayAwake } = await import('./batch.ts'); stayAwake(false);
await c.close(); server.closeAllConnections(); server.close();
console.log(`\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
