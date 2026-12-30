// Tests revising delivered photos (revise.ts) through the service's own tools, in real Photoshop, on a disposable tree laid out like
// Tedography's in ~/PhotoBridgeTrials/revise-tests (replaced on each run). Real sessions and ShMedia are not written; nothing is
// sent to Adobe. Opens and closes only its own documents.   npx tsx revise-test.ts
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(HOME, 'PhotoBridgeTrials/revise-tests');
process.env.PB_IMPORT_WAIT_MS ??= '0'; // no Tedography runs here: imports are imitated
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const FAKE = path.join(T, 'fake.txt'); writeFileSync(FAKE, 'ok'); process.env.PB_TEST_FILL = `@${FAKE}`; process.env.PB_REMOVAL_PREVIEW = 'off'; // a local stand-in for Adobe's Generative Fill
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${!ok && info !== '' ? `  (${String(info).slice(0, 1200)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const { sha } = await import('./session.ts'); const { framingReport, sinceDelivered } = await import('./framing-report.ts'); void framingReport;
const realBefore = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const st = (n: string) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const setState = (n: string, f: (s: any) => void) => { const s = st(n); f(s); writeFileSync(path.join(T, n, 'state.json'), JSON.stringify(s, null, 1)); };

// A JPEG photo and a HEIC photo, both exported from the Edit Queue.
const WJ = 'IMG_0100__tdg0a0a0a01', WH = 'IMG_0200__tdg0a0a0a02', HEIC = path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'), OJ = J('Media/Trip/IMG_0100.jpg'), OH = J('Media/Trip/IMG_0200.HEIC'), RET = J('Edit/Exported TIFFs');
mkdirSync(path.dirname(OJ), { recursive: true }); execFileSync('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', '-Z', '1800', HEIC, '--out', OJ], { stdio: 'ignore' }); // small, for speed
execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', '-Z', '1800', HEIC, '--out', OH], { stdio: 'ignore' }); put(J(`Edit/Active Edits/${WJ}.jpg`), OJ); put(J(`Edit/Active Edits/${WH}.HEIC`), OH); mkdirSync(RET, { recursive: true });
const manifest = (note: string) => writeFileSync(J('Edit/manifest.json'), JSON.stringify({ entries: [
  { sourceAssetId: 'j1', originalFilename: 'IMG_0100.jpg', originalBasename: 'IMG_0100', note, exportedFilename: `${WJ}.jpg`, exportedAt: new Date().toISOString() },
  { sourceAssetId: 'h1', originalFilename: 'IMG_0200.HEIC', originalBasename: 'IMG_0200', note: '', exportedFilename: `${WH}.HEIC`, exportedAt: new Date().toISOString() }] }));
manifest('brighter'); const oj = sha(OJ), oh = sha(OH);

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8798, signin: false });
const c = new Client({ name: 'revise-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 300000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join('\n'), err: !!r.isError }; };
const { Guard } = await import('./guard.ts'); const g = new Guard();
const openHere = () => g.read<string[]>(`var a=[]; for (var i=0;i<app.documents.length;i++){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(T)})===0) a.push(p); } return J(a);`);
const started = (t: string) => t.match(/Started session (\S+):/)?.[1] ?? '', codeIn = (t: string) => t.match(/APPROVAL CODE: (\w+)/)?.[1] ?? 'none';
const deliver = async () => { const q = await call('request_delivery'), d = await call('deliver', { approval_code: codeIn(q.t) }); return { q, d }; };
const sessions = () => readdirSync(T).filter((n) => existsSync(path.join(T, n, 'state.json')));

try {
  // ---- The first edit, delivered ----
  let r = await call('start_editing', { name: 'revise IMG_0100' }); check('revise something never delivered: refused, nothing made', r.err && /has not delivered IMG_0100/.test(r.t) && !sessions().length, r.t);
  r = await call('start_editing', { name: 'IMG_0100' }); const s1 = started(r.t); check('first edit started', !!s1, r.t);
  await call('raw_geometry', { crop: { top: 2 }, preview_long_edge: 600 }); await call('raw_set_settings', { shadows: 20, preview_long_edge: 600 }); await call('start_photoshop_editing');
  await call('make_mask', { name: 'Spot', ellipses: [{ x: 50, y: 50, w: 20, h: 20 }] });
  r = await call('local_adjustment', { name: 'Lift', brightness: 6 }); check('a Photoshop layer added', !r.err, r.t);
  let x = await deliver(); check('first version delivered', !x.d.err && existsSync(path.join(RET, `${WJ}_edited_photobridge.jpg`)), x.q.t.slice(-500) + x.d.t);
  const v1 = st(s1), master1 = v1.delivered.files.find((f: any) => f.role === 'master PSD'), jpg1 = v1.delivered.files.find((f: any) => f.role === 'finished JPEG');

  // ---- Asking for it again ----
  r = await call('start_editing', { name: 'IMG_0100' }); check('named again without "revise": refused, and says how to revise', r.err && r.t.includes(`"revise ${WJ}"`) && sessions().length === 1, r.t);
  r = await call('list_waiting'); check('list_waiting explains revising', /1 already delivered[^\n]*"revise IMG_1234"/.test(r.t), r.t);

  // ---- Things that must stop it before anything is made ----
  const active = readFileSync(path.join(T, 'active.json'), 'utf-8');
  renameSync(master1.path, `${master1.path}.away`); r = await call('start_editing', { name: 'revise IMG_0100' }); renameSync(`${master1.path}.away`, master1.path);
  check('master PSD missing: refused, nothing made', r.err && /master PSD .* was not found/.test(r.t) && sessions().length === 1 && readFileSync(path.join(T, 'active.json'), 'utf-8') === active, r.t);

  // ---- The revision ----
  r = await call('start_editing', { name: 'revise IMG_0100' }); const s2 = started(r.t), a = s2 ? st(s2) : null;
  check('revision started from the delivered version', !r.err && !!a && a.revision.of === s1 && /starts from the version delivered/.test(r.t), r.t);
  check('   the first edit\'s note is not repeated; the waiting v1 is pointed out', !/brighter/.test(r.t) && /TELL TED: \S+_edited_photobridge\.jpg is still waiting/.test(r.t), r.t);
  check('   in the Photoshop phase, on a copy, open and not set aside', a?.phase === 'photoshop' && !a.setAside && (await openHere()).join() === a.ps.path && a.ps.path !== master1.path, (await openHere()).join());
  const doc = await g.probe(a!.ps.docId, 20); check('   layers and masks are there', doc.doc!.layers.some((l) => /Lift/.test(l)) && doc.doc!.channels.includes('Spot'), JSON.stringify(doc.doc));
  r = await call('undo'); check('   undo can\'t go back past the delivered version', r.err, r.t);
  r = await call('preview_whole', { long_edge: 600 }); check('   preview works', !r.err, r.t);
  r = await call('local_adjustment', { name: 'Lift', brightness: 15 }); check('   the existing layer can be changed', !r.err && /replaced/.test(r.t), r.t);
  const rc = (t: string) => /(?:UPLOAD|KEEP) CODE:? ([A-Z0-9]{4})/.exec(t)?.[1] ?? '????'; // what Ted wanted: an object removed from a delivered photo
  r = await call('remove_object', { step: 'propose', name: 'shadow', mask: 'Shadow', polygon: [{ x: 10, y: 60 }, { x: 25, y: 60 }, { x: 25, y: 80 }, { x: 10, y: 80 }] }); r = await call('remove_object', { step: 'generate', code: rc(r.t) });
  while (!r.err && /^Still generating/.test(r.t)) r = await call('remove_object', { step: 'result' });
  check('   Generative Fill works in a revision', !r.err, r.t); r = await call('remove_object', { step: 'keep', code: rc(r.t) }); check('   … and is kept', !r.err && st(s2).removals.length === 1, r.t);
  r = await call('set_aside_session', {}); r = await call('list_waiting'); check('   set aside: listed as a revision', /Revision of the delivered version, session \S+: set aside/.test(r.t) && !/already delivered/.test(r.t), r.t);
  r = await call('start_editing', { name: 'IMG_0100' }); check('   resumed by the plain name', !r.err && /Resumed/.test(r.t) && sessions().length === 2, r.t);

  // Ted imports v1 while the revision is being edited.
  renameSync(jpg1.path, path.join(path.dirname(OJ), path.basename(jpg1.path)));
  const q = await call('request_delivery'); check('v1 imported meanwhile: a code is issued all the same', codeIn(q.t) !== 'none', q.t);
  check('   compared with the delivered version, not the original', /the version delivered earlier/.test(q.t) && !/ORIGINAL FRAMING/.test(q.t), q.t.slice(0, 600));
  check('   framing still counted from the original, with the crop', /98(\.\d)?% of the original's area/.test(q.t), q.t.match(/Final:[^\n]*/)?.[0]);
  check('   the name announced is v2', q.t.includes(`${WJ}_edited_photobridge_v2.jpg`), q.t.slice(-900));
  const d = await call('deliver', { approval_code: codeIn(q.t) }); const v2 = st(s2);
  check('delivered as v2 although v1 has left the return folder', !d.err && existsSync(path.join(RET, `${WJ}_edited_photobridge_v2.jpg`)), d.t);
  const rec = JSON.parse(readFileSync(v2.delivered.record, 'utf-8')); check('   the record names the version it revises and the generated content', rec.generatedContent?.length === 1 && rec.revisionOf?.session === s1 && rec.revisionOf.code === v1.delivered.code);
  check('   the first master and JPEG are untouched', sha(master1.path) === master1.sha && sha(path.join(path.dirname(OJ), path.basename(jpg1.path))) === jpg1.sha && v2.delivered.files[0].path !== master1.path);
  renameSync(path.join(RET, `${WJ}_edited_photobridge_v2.jpg`), path.join(path.dirname(OJ), `${WJ}_edited_photobridge_v2.jpg`));
  r = await call('check_import'); check('import check of the revision: verified, self-check passed', /VERIFIED/.test(r.t) && /all passed/.test(r.t), r.t);
  check('   its working files are cleared', !!st(s2).tidied && !existsSync(v2.ps.path));

  // ---- A revision of the revision, whose session has been cleared; Ted has worked on the master himself; a new note; generated content ----
  const master2 = v2.delivered.files.find((f: any) => f.role === 'master PSD'); manifest('remove the shadow');
  const h = await g.act<number>('test: Ted edits the master', `var d = pbOpen(File(${JSON.stringify(master2.path)})); d.artLayers.add().name = 'Ted'; d.save(); d.close(SaveOptions.DONOTSAVECHANGES); return J(1);`, 90); void h;
  r = await call('start_editing', { name: 'revise IMG_0100' }); const s3 = started(r.t);
  check('revised again, from v2, after its working files were cleared', !!s3 && st(s3).revision.of === s2 && st(s3).revision.earlier.length === 2, r.t);
  check('   a master Ted changed is used as it is, and said', /master PSD has changed since/.test(r.t) && (await g.probe(st(s3).ps.docId, 20)).doc!.layers.includes('Ted'), r.t);
  check('   a new Edit Queue note is passed on', /remove the shadow/.test(r.t), r.t);
  check('   earlier generated content is still declared', st(s3).removals.length === 1 && st(s3).removals[0].name === 'shadow' && st(s3).removals[0].layer === rec.generatedContent[0].layer);
  // return_to_raw, then Photoshop again: no longer on the delivered version
  r = await call('return_to_raw', { confirm_discard: true }); check('   return_to_raw: back in the RAW phase with the delivered settings', !r.err && /Shadows2012="\+?20"/.test(st(s3).revisions[0].xml), r.t);
  await call('start_photoshop_editing'); r = await call('request_delivery'); check('   a new render is compared with the original again', /Before \(the start\)/.test(r.t) && codeIn(r.t) !== 'none', r.t);
  r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('   cancelled', !r.err && (await openHere()).length === 0, r.t);
  r = await call('start_editing', { name: 'IMG_0100' }); check('   after cancelling, the plain name is refused again', r.err && /"revise /.test(r.t), r.t);

  // ---- Photoshop can't open the copy: kept, and resumed later ----
  const { resolve } = await import('./sitting.ts'); const { startRevision } = await import('./revise.ts'); const { Session } = await import('./session.ts');
  const real = Session.prototype.resume; Session.prototype.resume = async () => { throw new Error('Photoshop is busy.'); };
  r = await call('start_editing', { name: 'revise IMG_0100' }); Session.prototype.resume = real; const s4 = sessions().sort().at(-1)!;
  check('Photoshop busy: the revision is kept, not open, and says what to do', r.err && /prepared but not open/.test(r.t) && !!st(s4).setAside, r.t);
  r = await call('start_editing', { name: 'IMG_0100' }); check('   and opens at the next attempt', !r.err && (await openHere()).length === 1 && existsSync(path.join(T, s4, 'before/photoshop-start.tif')), r.t);
  await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' });

  // ---- Damaged settings: the half-made session goes, the current one stays ----
  const xmpOf = (s: any) => s.delivered.files.find((f: any) => f.role === 'Camera Raw settings').path, n0 = sessions().length;
  const keep = readFileSync(xmpOf(v2)); appendFileSync(xmpOf(v2), ' '); r = await call('start_editing', { name: 'revise IMG_0100' }); writeFileSync(xmpOf(v2), keep);
  check('delivered settings changed: refused, nothing made', r.err && /have changed since the delivery/.test(r.t) && sessions().length === n0, r.t);
  const item = resolve('revise IMG_0100'), copy = structuredClone(item.revise!); (copy.s as any).arw = undefined;
  const was = readFileSync(path.join(T, 'active.json'), 'utf-8'); const e = await startRevision(item.item!, 'half-made', copy).then(() => '', (y) => (y as Error).message);
  check('failure half-way: the new session is removed and the current one is as before', /could not be prepared/.test(e) && !existsSync(path.join(T, 'half-made')) && readFileSync(path.join(T, 'active.json'), 'utf-8') === was, e);

  // ---- Delivered without a Photoshop phase ----
  r = await call('start_editing', { name: 'IMG_0200' }); const h1 = started(r.t); await call('raw_set_settings', { exposure: 0.3, preview_long_edge: 600 }); x = await deliver();
  check('a photo delivered from the RAW phase', !x.d.err && !st(h1).ps, x.d.t);
  r = await call('start_editing', { name: 'revise IMG_0200' }); const h2 = started(r.t);
  check('   its revision starts in the RAW phase with the delivered settings', !r.err && st(h2).phase === 'raw' && /Exposure2012="\+?0\.30?"/.test(readFileSync(st(h2).xmp, 'utf-8')), r.t);
  r = await call('raw_set_settings', { contrast: 10, preview_long_edge: 600 }); check('   and can be edited', !r.err, r.t);
  // As if it were a NEF, whose import replaces the display: v1 must be imported first.
  setState(h2, (s) => { s.target.replaces = true; }); { const s = new Session(path.join(T, h2, 'state.json')); const m = await s.requestDelivery().then(() => '', (y) => (y as Error).message); check('   NEF rule: refused while v1 waits for import', /has not been imported yet/.test(m), m); }
  setState(h2, (s) => { delete s.target.replaces; }); x = await deliver(); check('   other photos: both may wait; delivered as v2', !x.d.err && existsSync(path.join(RET, `${WH}_edited_photobridge.jpg`)) && existsSync(path.join(RET, `${WH}_edited_photobridge_v2.jpg`)), x.d.t);

  unlinkSync(J(`Edit/Active Edits/${WH}.HEIC`)); r = await call('start_editing', { name: 'revise IMG_0200' }); check('export tidied away: says to export again', r.err && /exports it again/.test(r.t), r.t);
  const F = (ps: any, s: number, o: number) => ({ original: { width: 100, height: 100, note: '' }, start: null, cameraRaw: { width: 100, height: 100, changed: false }, photoshop: ps, final: { width: 1, height: 1, area_kept_of_start_pct: s, area_kept_of_original_pct: o } }) as any;
  check('framing: a Photoshop crop in the delivered version still counts', sinceDelivered(F({ changed: true, area_kept_pct: 80 }, 80, 80), F({ changed: false }, 100, 100)).final.area_kept_of_original_pct === 80 && sinceDelivered(F({ changed: true, area_kept_pct: 80 }, 80, 80), F({ changed: true, area_kept_pct: 50 }, 50, 50)).final.area_kept_of_original_pct === 40);
  check('the originals are unchanged', sha(OJ) === oj && sha(OH) === oh);
} finally {
  await g.act('test: close its own documents', `for (var i=app.documents.length-1;i>=0;i--){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(T)})===0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } return J(1);`, 60).catch(() => {});
  const { closeReview } = await import('./preview-review.ts'); for (const n of sessions()) await closeReview(path.join(T, n, 'review')).catch(() => {});
  await c.close(); server.close();
}
check('the real current session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realBefore);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
