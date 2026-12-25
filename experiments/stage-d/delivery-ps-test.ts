// End-to-end test of delivery through PhotoBridge's own tools and Photoshop, into a disposable tree laid out like Tedography's
// (~/PhotoBridgeTrials/delivery-ps-tests). One kind per run, because the service keeps its session:
//   npx tsx delivery-ps-test.ts slide     (DSC02703: settings, Photoshop phase, PSD + JPEG + sidecar)
//   npx tsx delivery-ps-test.ts photo     (IMG_7171: settings only, JPEG + settings into the archive)
// Closes only the PSD it made. The tree is kept for inspection; the next run replaces it.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const which = process.argv[2] as 'slide' | 'photo', HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(process.env.PB_TEST_VOLUME ?? path.join(HOME, 'PhotoBridgeTrials'), `delivery-ps-tests/${which}`);
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 700)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); if (existsSync(from)) { copyFileSync(from, f); chmodSync(f, 0o644); } else writeFileSync(f, from); };
const realActive = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const { sha } = await import('./session.ts');
const W = 'IMG_7171__tdg0f1023d0';
if (which === 'slide') {
  put(J('Slides/Scans/TB/DSC02703.ARW'), path.join(HOME, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW'));
  put(J('Slides/Hand Edits/TB/work/DSC02703.ARW'), J('Slides/Scans/TB/DSC02703.ARW'));
  put(J('Slides/Hand Edits/TB/work/DSC02703.xmp'), path.join(REAL, 'inputs/DSC02703.slidescan.xmp'));
  execFileSync('npx', ['tsx', 'start.ts', 'ps-slide', 'slide', J('Slides/Hand Edits/TB/work/DSC02703.ARW')], { stdio: 'inherit' });
} else {
  put(J('Media/Trip/IMG_7171.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'));
  put(J(`Edit/Active Edits/${W}.HEIC`), J('Media/Trip/IMG_7171.HEIC'));
  put(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [{ sourceAssetId: 'a1', originalFilename: 'IMG_7171.HEIC', originalBasename: 'IMG_7171', note: '', exportedFilename: `${W}.HEIC` }] }));
  mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
  execFileSync('npx', ['tsx', 'start.ts', 'ps-photo', 'photo', J(`Edit/Active Edits/${W}.HEIC`)], { stdio: 'inherit' });
}
const name = which === 'slide' ? 'ps-slide' : 'ps-photo';
const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 'delivery-ps-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError }; };

// Preview can refuse a question while its windows are closing, so ask again before giving up.
const previews = () => { for (let n = 0; ; n++) try { return Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(BASE + '/')})===0; } catch(e){ return false; } }).length`], { encoding: 'utf-8' })); } catch (e) { if (n === 4) throw e; execFileSync('sleep', ['1']); } };
let r = await call('deliver', { approval_code: 'K7Q2' }); check('deliver before any code: refused', r.err && /request_delivery first/.test(r.t), r.t);
r = await call(which === 'slide' ? 'raw_set_settings' : 'raw_set_settings', { exposure: 0.3, preview_long_edge: 800 }); check('an edit', !r.err, r.err ? r.t : '');
r = await call('waiting_for_ted', { kind: 'approval', about: 'test' }); check(which === 'slide' ? 'slide, color review before DustMagic: no delivery reminder' : 'photo in the RAW phase: reminded to prepare delivery first', /call request_delivery now/.test(r.t) === (which === 'photo'), r.t);
if (which === 'slide') { r = await call('start_photoshop_editing'); check('into Photoshop', !r.err, r.err ? r.t : ''); }
r = await call('request_delivery'); const code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1];
check('request_delivery: checks pass, JPEG matches the flattened document, code issued', !r.err && !!code && /flattened document: [0-1]\.\d\d levels/.test(r.t), r.t);
check('the final comparison is open in Preview, with the code', /Opened in Preview/.test(r.t) && previews() === 2, previews());
check('request_delivery reports the framing', /\nFraming: original \d+ × \d+/.test(r.t) && /\nFinal: \d+ × \d+, [\d.]+% of the original's area/.test(r.t), r.t.match(/Framing:[\s\S]*?Final:[^\n]*/)?.[0] ?? r.t);
const before = JSON.stringify(readdirSync(J(which === 'slide' ? 'Slides/Hand Edits/TB' : 'Edit/Exported TIFFs')));
r = await call('deliver', { approval_code: 'AAAA' }); check('wrong code: refused, nothing written', r.err && /not the current approval code/.test(r.t) && JSON.stringify(readdirSync(J(which === 'slide' ? 'Slides/Hand Edits/TB' : 'Edit/Exported TIFFs'))) === before, r.t);
if (which === 'photo') {
  r = await call('raw_set_settings', { exposure: 0.35, preview_long_edge: 800 });
  r = await call('deliver', { approval_code: code! }); check('an edit after the code: the code no longer delivers', r.err && /changed after the approval code/.test(r.t), r.t);
  r = await call('request_delivery'); const c2 = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('a new code for the new version', !r.err && !!c2 && c2 !== code, r.err ? r.t : c2);
  r = await call('deliver', { approval_code: c2! });
} else {
  // Another picture Ted has open, in front, with unsaved work: it must stay open, in front and unsaved.
  execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript "var d = app.documents.add(200, 200, 72, 'teds-own'); d.artLayers.add(); 1"`]);
  r = await call('deliver', { approval_code: code! });
}
const docs = () => execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(`var a=[]; for (var i=0;i<app.documents.length;i++){ var p=''; try{p=app.documents[i].fullName.fsName}catch(e){} a.push(app.documents[i].name+'|'+p+'|'+app.documents[i].saved); } var f=''; try{f=app.activeDocument.name}catch(e){} a.join(';')+';active:'+f`)}`], { encoding: 'utf-8' }).trim();
{ const d = docs(); check('deliver closes its own document in Photoshop', /PhotoBridge has closed \S+ in Photoshop/.test(r.t) && !d.includes(BASE + '/'), d);
  if (which === 'slide') { check('Ted\'s other document stays open, in front, unsaved', /teds-own\|\|false/.test(d) && /active:teds-own$/.test(d), d);
    execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript "for (var i=app.documents.length-1;i>=0;i--) if (app.documents[i].name==='teds-own') app.documents[i].close(SaveOptions.DONOTSAVECHANGES); 1"`]); } }
check('the one approval closes the comparison', /has closed its 2 comparison windows/.test(r.t) && previews() === 0, previews());
check('deliver with the code: done', !r.err && /^Delivered/.test(r.t), r.t);
const st = JSON.parse(readFileSync(path.join(T, name, 'state.json'), 'utf-8'));
const files = (st.delivered?.files ?? []) as Array<{ role: string; path: string; sha: string }>;
check('every delivered file matches its fingerprint now', files.length > 0 && files.every((f) => sha(f.path) === f.sha), files.map((f) => path.basename(f.path)).join(', '));
const jpg = files.find((f) => f.role === 'finished JPEG')?.path ?? '';
if (which === 'slide') {
  check('slide: JPEG and PSD in Hand Edits/TB', /Hand Edits\/TB\/DSC02703-PhotoBridge-v1\.jpg$/.test(jpg) && files.some((f) => /Hand Edits\/TB\/DSC02703-PhotoBridge\.psd$/.test(f.path)));
  check('slide: working sidecar holds the delivered settings (exposure +0.30)', /Exposure2012="\+0\.30"/.test(readFileSync(J('Slides/Hand Edits/TB/work/DSC02703.xmp'), 'utf-8')));
} else {
  check('photo: JPEG in Exported TIFFs, named for Import', jpg === J('Edit/Exported TIFFs', `${W}_edited_photobridge.jpg`), jpg);
  check('photo: settings and record in PhotoBridge Masters', existsSync(J(`PhotoBridge Masters/Digital Photos/${W}/ps-photo/record.json`)) && /Exposure2012="\+0\.35"/.test(readFileSync(J(`PhotoBridge Masters/Digital Photos/${W}/ps-photo/${W}.xmp`), 'utf-8')));
}
check('deliver reports the framing', /\nFraming: original/.test(r.t), r.t);
{ const rec = JSON.parse(readFileSync(files.find((f) => f.role === 'delivery record')!.path, 'utf-8')), fr = rec.framing;
  const dims = execFileSync('/usr/local/bin/exiftool', ['-n', '-s3', '-ImageWidth', '-ImageHeight', jpg], { encoding: 'utf-8' }).trim().split('\n').map(Number);
  check('the delivery record holds the framing, and its final size is the JPEG\'s', !!fr && fr.final.width === dims[0] && fr.final.height === dims[1] && typeof fr.final.area_kept_of_original_pct === 'number' && !!fr.original.width, JSON.stringify(fr)); }
const meta = execFileSync('/usr/local/bin/exiftool', ['-n', '-s3', '-DateTimeOriginal', '-Orientation', '-ProfileDescription', jpg], { encoding: 'utf-8' }).trim().split('\n');
check('delivered JPEG: date, orientation 1, sRGB', meta.length === 3 && meta[1] === '1' && /sRGB/.test(meta[2]!), meta.join(' | '));
r = await call('deliver', { approval_code: code! }); check('delivering twice: refused', r.err && /already delivered/.test(r.t), r.t);
check('the real active session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realActive);
// Close, without saving, only documents inside this test's own disposable folder (its render and PSD).
execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName.indexOf(${JSON.stringify(BASE + '/')}) === 0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`)}`]);
await c.close(); server.closeAllConnections(); server.close();
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
