// Tests the quick hand-over between the photos of a batch (Ted's request, 30 Dec 2026): the next finished photo is shown from its saved
// files, without opening its PSD in Photoshop, and deliver itself checks the import and opens the next photo. Disposable tree in
// ~/PhotoBridgeTrials/handover-tests (replaced on each run); Tedography's import is imitated. Uses Photoshop and Preview:
//   npx tsx handover-test.ts      Closes only its own documents.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
sharp.cache(false);
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), SRC = path.join(HOME, 'PhotoBridgeTrials/nef-probe'), BASE = path.join(HOME, 'PhotoBridgeTrials/handover-tests');
process.env.PB_IMPORT_WAIT_MS = '6000';
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(path.join(HOME, 'PhotoBridgeTrials/handover-tests'), { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${!ok && info !== '' ? `  (${String(info).slice(0, 1500)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const { sha } = await import('./session.ts');
const N = ['L1', 'L2', 'L3', 'L5', 'L9'], W = (n: string) => `${n}__tdg0f1023d0`, OUT = J('Edit/Exported TIFFs');
for (const n of N) { put(J(`Media/Trip/${n}.NEF`), path.join(SRC, `${n}.NEF`)); put(J(`Edit/Active Edits/${W(n)}.NEF`), J(`Media/Trip/${n}.NEF`)); } mkdirSync(OUT, { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: N.map((n) => ({ sourceAssetId: `asset-${n}`, originalFilename: `${n}.NEF`, originalBasename: n, note: '', exportedFilename: `${W(n)}.NEF` })) }));

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 'handover-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const t = Date.now(), r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 180000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, images: r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')) as Buffer[], ms: Date.now() - t }; };
const batch = () => JSON.parse(readFileSync(path.join(T, 'batch.json'), 'utf-8')), active = () => JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session as string, st = (n = active()) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const codeIn = (t: string) => t.match(/APPROVAL CODE: (\w+)/)?.[1] ?? '';
const askPreviews = () => Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(BASE + '/')})===0; } catch(e){ return false; } }).length`], { encoding: 'utf-8' }));
const previews = () => { for (let i = 0; ; i++) try { return askPreviews(); } catch (e) { if (i === 4) throw e; execFileSync('/bin/sleep', ['1']); } };
const { Guard } = await import('./guard.ts'); const g = new Guard();
const docs = () => g.read<string[]>(`var a=[]; for (var i=0;i<app.documents.length;i++){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(BASE)})===0) a.push(p); } return J(a);`);
const closeMine = () => g.act('close test documents', `for (var i=app.documents.length-1;i>=0;i--){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(BASE + '/')})===0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } return J(true);`, 60);
/** Imports what arrives in Exported TIFFs, as Tedography does for a NEF photo: into the display folder, under its fingerprint. */
let importing = true, damage = false;
const importer = setInterval(() => { if (!importing) return; for (const f of readdirSync(OUT).filter((x) => /\.jpg$/.test(x))) { const from = path.join(OUT, f), n = f.split('__')[0]!, h = sha(from), to = J('Media/Trip/.tedography-display', `${n}__${h.slice(0, 12)}.jpg`); mkdirSync(path.dirname(to), { recursive: true }); if (damage) writeFileSync(from, Buffer.concat([readFileSync(from), Buffer.from('x')])); renameSync(from, to); } }, 700);
const small = (f: string | Buffer) => sharp(f).removeAlpha().toColourspace('srgb').resize(300, 200, { fit: 'fill' }).raw().toBuffer(), diff = async (a: string | Buffer, b: string | Buffer) => { const [x, y] = [await small(a), await small(b)]; let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i]! - y[i]!); return s / x.length; };
const times: number[] = [];
try {
  // ---- While Ted is away: five photos finished ----
  let r = await call('start_batch', { pictures: N }); check('five photos as a batch', !r.err && /Batch of 5/.test(r.t), r.t);
  const ses: Record<string, string> = {}, code: Record<string, string> = {}, psd: Record<string, string> = {};
  for (const [i, n] of N.entries()) {
    ses[n] = active(); await call('raw_set_settings', { exposure: 0.1 * (i + 1), preview_long_edge: 600 }); await call('start_photoshop_editing'); await call('local_adjustment', { name: 'Lift', brightness: 5 + i });
    r = await call('request_delivery'); code[n] = st().pending.code; psd[n] = sha(st().ps.path);
    r = await call('batch_next', { current: 'done', ted_is_here: false }); const k = st(ses[n]).pending;
    check(`${n}: put away with the picture it will be shown from`, !r.err && k.held && !!k.kept && sha(k.kept.after) === k.kept.afterSha && k.kept.layers.includes('Lift - curves'), r.t);
  }
  check('nothing is open in Photoshop', (await docs()).length === 0);
  { // The next photo is found by its session alone. With 100 exports waiting, looking through them and the library took 13 s for each photo.
    const { resolve } = await import('./sitting.ts'), list = readFileSync(J('Edit/manifest.json')), tried = (n: string) => { try { return resolve(n).resume?.name ?? 'nothing'; } catch (e) { return `refused: ${(e as Error).message}`; } };
    writeFileSync(J('Edit/manifest.json'), 'unreadable');
    const byName = tried('L3'), bySession = tried(ses.L3!); writeFileSync(J('Edit/manifest.json'), list);
    check('a batch photo is found by its session, without looking through what is waiting', bySession === ses.L3 && /^refused/.test(byName), `${bySession} / ${byName}`);
    check('… and the same one by its name', tried('L3') === ses.L3);
    // By name, only the named photo is examined: another export that can't even be read doesn't matter.
    const { waitingItems } = await import('./sitting.ts'), { nefProblem } = await import('./nef.ts'), other = J(`Edit/Active Edits/${W('L5')}.NEF`); chmodSync(other, 0);
    let all = ''; try { waitingItems(); } catch (e) { all = (e as Error).message; }
    check('a photo is found by its name without examining the others', /EACCES|permission/i.test(all) && tried('L3') === ses.L3 && tried(W('L3')) === ses.L3, all); chmodSync(other, 0o644);
    check('… with the same details as in the whole list', JSON.stringify(waitingItems(undefined, 'l3')) === JSON.stringify(waitingItems().filter((w) => w.name === 'L3')));
    const x = path.join(BASE, 'kind.NEF'); copyFileSync(path.join(SRC, 'L1.NEF'), x); chmodSync(x, 0o644); const first = nefProblem(x), again = nefProblem(x);
    writeFileSync(x, await sharp({ create: { width: 40, height: 30, channels: 3, background: '#888' } }).tiff().toBuffer());
    check('the remembered Nikon check notices that a file was replaced', first === null && again === null && /not a Nikon RAW file/.test(nefProblem(x) ?? ''), `${first} ${again} ${nefProblem(x)}`); rmSync(path.join(BASE, 'kind.NEF'));
  }
  // ---- Ted is back ----
  r = await call('batch_next', { current: 'none', ted_is_here: true });
  check('the first photo: shown with its code, Photoshop not used', !r.err && /NEXT: L1/.test(r.t) && codeIn(r.t) === code.L1 && previews() === 3 - (/Original \(the original framing\)/.test(r.t) ? 0 : 1) && (await docs()).length === 0 && st().ps.parked, r.t);
  check('what he is told: deliver only', /call deliver, and nothing else/.test(r.t));
  { const px = (f: string) => sharp(f).removeAlpha().raw().toBuffer(), [a, b] = [await px(st().pending.kept.after), await px(st().pending.jpg)]; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!);
    check('the picture shown is the JPEG that would be delivered, within the limit request_delivery allows for JPEG compression', a.length === b.length && s / a.length < 2 && (await diff(r.images[1]!, st().pending.jpg)) < 2, `${a.length} ${b.length} ${s / a.length}`); console.log(`      average difference ${(s / a.length).toFixed(3)} levels`); }
  r = await call('deliver', { approval_code: 'AAAA' }); check('a wrong code: nothing delivered, nothing further opened, pictures stay open', r.err && /not the current approval co/.test(r.t) && active() === ses.L1 && previews() >= 2 && readdirSync(OUT).length === 0, r.t);
  const jpg1 = st().pending.jpgSha;
  r = await call('deliver', { approval_code: code.L1! }); times.push(r.ms);
  check('one step: delivered, import verified, next photo shown with its own code', !r.err && /Delivered \(each file/.test(r.t) && /IMPORT CHECK \(L1__\w+\): VERIFIED/.test(r.t) && /NEXT: L2/.test(r.t) && codeIn(r.t) === code.L2 && active() === ses.L2 && previews() >= 2 && r.images.length >= 2, r.t);
  check('… the import is exactly the approved JPEG, and the master PSD the one that was put away', existsSync(J('Media/Trip/.tedography-display', `L1__${jpg1.slice(0, 12)}.jpg`)) && st(ses.L1).delivered.files.find((f: any) => f.role === 'master PSD').sha === psd.L1);
  { const { resolve } = await import('./sitting.ts'); let why = ''; try { resolve(ses.L1!); } catch (e) { why = (e as Error).message; } check('… a delivered session is still not handed out again by its session name', /was delivered|Nothing waiting matches/.test(why), why); }
  check('… nothing opened in Photoshop, and the first photo\'s working files cleared', (await docs()).length === 0 && !!st(ses.L1).tidied);
  check('… no word left of check_import or batch_next as the next thing to do', !/In this same turn, call check_import/.test(r.t) && !/in the same turn, call batch_next/.test(r.t), r.t);
  const log = readFileSync(path.join(T, 'log/calls.jsonl'), 'utf-8').trim().split('\n').map((l) => JSON.parse(l)).slice(-3); check('… and recorded as its three steps, the last under the new photo', log.map((x) => x.tool).join() === 'deliver,check_import,batch_next' && log[0].session === ses.L1 && log[2].session === ses.L2, JSON.stringify(log));
  r = await call('deliver', { approval_code: code.L1! }); check('the first photo\'s code does nothing for the second', r.err && active() === ses.L2 && !st().delivered, r.t);
  // ---- Ted wants a change: only now is the PSD opened ----
  r = await call('local_adjustment', { name: 'More', brightness: 10 });
  check('a change: the PSD is opened by itself and edited', !r.err && /Reopened its working document/.test(r.t) && (await docs()).length === 1 && !st().ps.parked, r.t);
  r = await call('deliver', { approval_code: code.L2! }); check('… the code he was shown no longer delivers', r.err && /changed after the approval code/.test(r.t) && readdirSync(OUT).length === 0, r.t);
  r = await call('request_delivery'); const n2 = codeIn(r.t); check('… a new code, with the change in the comparison', !r.err && !!n2 && n2 !== code.L2 && previews() >= 2, r.t);
  // ---- Import that does not come, and one that is wrong ----
  importing = false; r = await call('deliver', { approval_code: n2 });
  check('no import: delivered, and the batch waits; the next photo is not opened', !r.err && /Delivered \(each file/.test(r.t) && /NOT IMPORTED YET/.test(r.t) && /THE BATCH WAITS HERE/.test(r.t) && !/NEXT:/.test(r.t) && active() === ses.L2 && !st().tidied && previews() === 0, r.t);
  r = await call('batch_next', { current: 'done', ted_is_here: true }); check('… and batch_next refuses to go on', r.err && /has not been checked/.test(r.t), r.t);
  importing = true; r = await call('check_import'); check('… the import comes later: check_import verifies it and says to go on', /VERIFIED/.test(r.t) && /call batch_next with current "done"/.test(r.t), r.t);
  // Something fails between opening the third photo and showing it: no code is told, and asking again shows it.
  const pv = path.join(T, ses.L3!, 'previews'); renameSync(pv, `${pv}-away`); writeFileSync(pv, 'in the way');
  r = await call('batch_next', { current: 'done', ted_is_here: true }); check('it can\'t be shown: an error, and no code told', r.err && !r.t.includes(code.L3!) && st(ses.L3).pending.held, r.t);
  r = await call('deliver', { approval_code: code.L3! }); check('… and its code does not deliver yet', r.err && readdirSync(OUT).length === 0, r.t);
  rmSync(pv, { force: true }); renameSync(`${pv}-away`, pv);
  r = await call('batch_next', { current: 'done', ted_is_here: true }); check('… the third photo', !r.err && /NEXT: L3/.test(r.t) && codeIn(r.t) === code.L3, r.t);
  // Put off without ever being opened, and offered again.
  r = await call('batch_next', { current: 'later', ted_is_here: true }); check('put off unopened: kept with its code; the fourth comes', !r.err && /NEXT: L5/.test(r.t) && st(ses.L3).pending.held && st(ses.L3).pending.code === code.L3 && sha(st(ses.L3).ps.path) === psd.L3 && (await docs()).length === 0, r.t);
  damage = true; r = await call('deliver', { approval_code: code.L5! }); damage = false;
  check('a damaged import: the batch stops, Ted is told', !r.err && /Delivered \(each file/.test(r.t) && /: FAILED\./.test(r.t) && /THE BATCH STOPS HERE/.test(r.t) && !/NEXT:/.test(r.t) && active() === ses.L5 && !st().tidied, r.t);
  r = await call('batch_next', { current: 'done', ted_is_here: true }); check('… and batch_next refuses to go on by itself', r.err && /did not verify it \(failed\)/.test(r.t), r.t);
  // ---- Saved files that are not what they were ----
  const kept7 = st(ses.L9).pending.kept.after; writeFileSync(kept7, Buffer.concat([readFileSync(kept7), Buffer.from('x')]));
  r = await call('batch_next', { current: 'later', ted_is_here: true });
  check('the kept picture was altered: not shown; the PSD is opened instead, as before', !r.err && /NEXT: L9/.test(r.t) && /Reopened its working document/.test(r.t) && (await docs()).length === 1 && codeIn(r.t) === code.L9 && (await diff(st().pending.jpg, path.join(T, ses.L9!, 'before/current.tif'))) < 1, r.t);
  r = await call('deliver', { approval_code: code.L9!, go_on: false }); check('Ted wants to stop: delivered and verified, nothing further opened, PSD closed', !r.err && /VERIFIED/.test(r.t) && /wants to stop here/.test(r.t) && !/NEXT:/.test(r.t) && active() === ses.L9 && (await docs()).length === 0, r.t);
  const p3 = st(ses.L3).ps.path, good = readFileSync(p3), pixels = async (f: string) => { const d = await sharp(f).raw().toBuffer(); writeFileSync(path.join(BASE, 'px.bin'), d); return sha(path.join(BASE, 'px.bin')); }, shown3 = await pixels(st(ses.L3).pending.kept.after);
  r = await call('batch_next', { current: 'none', ted_is_here: true }); check('the photo put off is offered again, still unopened', !r.err && /NEXT: L3/.test(r.t) && codeIn(r.t) === code.L3 && st().ps.parked, r.t);
  r = await call('return_to_raw'); check('back to RAW is explained without opening it', !r.err && /layers \[Lift - curves\]/.test(r.t) && (await docs()).length === 0, r.t);
  writeFileSync(p3, Buffer.concat([good, Buffer.from('x')]));
  r = await call('deliver', { approval_code: code.L3! }); check('the PSD changed after he was shown the photo: not delivered', r.err && readdirSync(OUT).length === 0 && !st().delivered, r.t);
  r = await call('local_adjustment', { name: 'X', brightness: 5 }); check('… nor edited', r.err && /is not the file PhotoBridge saved/.test(r.t) && (await docs()).length === 0, r.t);
  writeFileSync(p3, good);
  check('… and its code is cancelled', !st().pending);
  r = await call('request_delivery'); const n3 = codeIn(r.t); check('… put right: the PSD is opened, and a new code given', !r.err && !!n3 && /Reopened its working document/.test(r.t), r.t);
  check('the picture shown from the saved files is, pixel for pixel, what the PSD holds', (await pixels(path.join(T, ses.L3!, 'before/current.tif'))) === shown3);
  r = await call('deliver', { approval_code: n3 }); check('the last photo: delivered and verified; what is unfinished is named', !r.err && /VERIFIED/.test(r.t) && /The batch is finished/.test(r.t) && /not checked in Tedography: L5/.test(r.t), r.t);
  r = await call('waiting_for_ted', { kind: 'question', about: 'x' }); check('nothing is left hanging', !r.err && !batch().working, r.t);
  check('Photoshop and Preview hold nothing of it', (await docs()).length === 0 && previews() === 0);
  check('the originals are unchanged', N.every((n) => sha(J(`Media/Trip/${n}.NEF`)) === sha(path.join(SRC, `${n}.NEF`))));
} catch (e) { check('no unexpected error', false, (e as Error).stack); }
clearInterval(importer); await closeMine().catch(() => {});
const { stayAwake } = await import('./batch.ts'); stayAwake(false);
await c.close(); server.closeAllConnections(); server.close();
console.log(`\nOne-step hand-over: ${times.map((x) => `${(x / 1000).toFixed(1)} s`).join(', ')}\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
