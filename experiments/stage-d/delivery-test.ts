// Tests pilot step 3 (start, approval codes, delivery, archive) without Photoshop, on a disposable folder tree laid out like
// Tedography's in ~/PhotoBridgeTrials/delivery-tests (removed at the end). Real sessions and ShMedia are only read.
//   npx tsx delivery-test.ts
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(process.env.PB_TEST_VOLUME ?? path.join(HOME, 'PhotoBridgeTrials'), 'delivery-tests');
// PB_TEST_VOLUME: run on another file system, for example an exFAT image like ShMedia.
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { Session, sha } = await import('./session.ts');
const { matchEditedFilename } = await import('/Users/tedshaffer/src/tedography/apps/api/src/editQueue/editedFilenameMatch.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 400)})` : ''}`); };
const realActive = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string | Buffer) => { mkdirSync(path.dirname(f), { recursive: true }); if (typeof from === 'string' && existsSync(from)) { copyFileSync(from, f); chmodSync(f, 0o644); } else writeFileSync(f, from); };
const start = (...a: string[]) => { try { return { ok: true, out: execFileSync('npx', ['tsx', 'start.ts', ...a], { encoding: 'utf-8', stdio: 'pipe' }) }; } catch (e: any) { return { ok: false, out: `${e.stdout}${e.stderr}` }; } };
const attempt = async (f: () => Promise<string> | string) => { try { return { ok: true, t: await f() }; } catch (e) { return { ok: false, t: (e as Error).message }; } };
const tree = (d: string): string[] => existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? tree(path.join(d, e.name)).map((x) => `${e.name}/${x}`) : [e.name]) : [];
const d9 = new Session(path.join(REAL, 'dsc06763-d9/state.json')); // read only: its slideScanXml
const realJpg = (n: string) => { const d = path.join(REAL, n, 'out'); return path.join(d, readdirSync(d).filter((f) => f.endsWith('.jpg')).sort().at(-1)!); };

// The tree: a slide prepared by "Prepare RAW for Lightroom", and a photo exported by the Edit Queue.
put(J('Slides/Scans/TB/DSC06763.ARW'), path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.ARW'), J('Slides/Scans/TB/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml);
put(J('Slides/Hand Edits/TB/DSC06763-Restored-v1.jpg'), 'an earlier finished edit');
put(J('Media/Trip/IMG_7171.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'));
put(J('Media/Trip/IMG_7171-Edit.jpg'), 'an earlier edit beside the original');
put(J('Media/Other/IMG_7171.HEIC'), 'another photo with the same name');
put(J('Media/Trip/.tedography-display/IMG_7171.HEIC'), J('Media/Trip/IMG_7171.HEIC')); // hidden: never the original
const W = 'IMG_7171__tdg0f1023d0';
put(J(`Edit/Active Edits/${W}.HEIC`), J('Media/Trip/IMG_7171.HEIC'));
put(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [{ sourceAssetId: 'a1', originalFilename: 'IMG_7171.HEIC', originalBasename: 'IMG_7171', note: '', exportedFilename: `${W}.HEIC` }] }));
put(J(`Edit/Exported TIFFs/${W}_edited.tif`), 'an earlier returned edit');
const manifestEntries = JSON.parse(readFileSync(J('Edit/manifest.json'), 'utf-8')).entries;

// 1. Starting.
let r = start('dt-slide', 'slide', J('Slides/Hand Edits/TB/work/DSC06763.ARW'));
const st = (n: string) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
check('slide starts from the prepared working ARW', r.ok, r.out.trim().split('\n').at(-1));
if (r.ok) { const s = st('dt-slide');
  check('   original is the master scan in Slides/Scans; prepared file recorded', s.source === J('Slides/Scans/TB/DSC06763.ARW') && s.prepared === J('Slides/Hand Edits/TB/work/DSC06763.ARW'), `${s.source} | ${s.prepared}`);
  check('   earlier finished edit protected; working sidecar left to the delivery check', s.protect.some((p: any) => p.path.endsWith('DSC06763-Restored-v1.jpg')) && !s.protect.some((p: any) => p.path.endsWith('.xmp')), s.protect.map((p: any) => path.basename(p.path)).join(', ')); }
r = start('dt-photo', 'photo', J(`Edit/Active Edits/${W}.HEIC`));
check('photo starts from the Edit Queue export', r.ok, r.out.trim().split('\n').at(-1));
if (r.ok) { const s = st('dt-photo');
  check('   original is the identical library file (not the same-named other photo, not the hidden display copy)', s.source === J('Media/Trip/IMG_7171.HEIC'), s.source);
  check('   protected: the edit beside the original and the earlier returned edit', ['IMG_7171-Edit.jpg', `${W}_edited.tif`].every((n) => s.protect.some((p: any) => path.basename(p.path) === n)), s.protect.map((p: any) => path.basename(p.path)).join(', ')); }
r = start('dt-bad1', 'slide', J('Slides/Scans/TB/DSC06763.ARW')); check('refused: a slide not started from Hand Edits/<batch>/work', !r.ok && /working ARW/.test(r.out), r.out.trim());
put(J('Media/Copy/IMG_7171.HEIC'), J('Media/Trip/IMG_7171.HEIC'));
r = start('dt-bad2', 'photo', J(`Edit/Active Edits/${W}.HEIC`)); check('refused: two identical library originals (which one is it?)', !r.ok && /found 2/.test(r.out), r.out.trim());
rmSync(J('Media/Copy'), { recursive: true });
check('refused starts left no session behind', !existsSync(path.join(T, 'dt-bad1')) && !existsSync(path.join(T, 'dt-bad2')));

// 2. Approval codes and delivery, with stand-in files for what Photoshop would have saved.
const fake = (name: string, kind: 'slide' | 'photo') => {
  const file = path.join(T, name, 'state.json'), s = new Session(file);
  put(s.p('out', `${s.s.stem}-PhotoBridge.jpg`), realJpg(kind === 'slide' ? 'dsc06763-d9' : 'img7171-d10'));
  put(s.p('work', `${s.s.stem}-PhotoBridge.psd`), `stand-in PSD for ${name}`);
  s.s.delivering = null; // as after Claude Code has checked an interrupted delivery
  s.s.pending = { code: 'K7Q2', jpg: s.p('out', `${s.s.stem}-PhotoBridge.jpg`), jpgSha: sha(s.p('out', `${s.s.stem}-PhotoBridge.jpg`)), psd: s.p('work', `${s.s.stem}-PhotoBridge.psd`), psdSha: sha(s.p('work', `${s.s.stem}-PhotoBridge.psd`)), rev: s.s.rev, psState: null, at: new Date().toISOString() };
  s.save(); return new Session(file);
};
const slideBefore = tree(J('Slides')).join('|');
let s = fake('dt-slide', 'slide');
let a = await attempt(() => s.deliver('ZZZZ')); check('wrong code: refused, nothing written', !a.ok && /not the current approval code/.test(a.t) && tree(J('Slides')).join('|') === slideBefore, a.t);
appendFileSync(s.s.pending!.jpg, '!'); a = await attempt(() => s.deliver('K7Q2'));
check('JPEG changed after the code: refused, code cancelled, nothing written', !a.ok && /the JPEG changed/.test(a.t) && new Session(s.file).s.pending === null && tree(J('Slides')).join('|') === slideBefore, a.t);
s = fake('dt-slide', 'slide'); s.s.pending!.rev = s.s.rev + 1; s.save(); s = new Session(s.file);
a = await attempt(() => s.deliver('k7q2')); check('settings changed after the code: refused', !a.ok && /Camera Raw settings changed/.test(a.t), a.t);
s = fake('dt-slide', 'slide');
a = await attempt(() => s.deliver('k7q2 ')); check('slide delivered with the code as Ted typed it', a.ok, a.t);
const hand = J('Slides/Hand Edits/TB');
check('   JPEG and master PSD in Hand Edits/<batch> under new names', existsSync(path.join(hand, 'DSC06763-PhotoBridge-v1.jpg')) && existsSync(path.join(hand, 'DSC06763-PhotoBridge.psd')), readdirSync(hand).join(', '));
check('   delivered JPEG identical to the approved one', sha(path.join(hand, 'DSC06763-PhotoBridge-v1.jpg')) === s.s.pending?.jpgSha || sha(path.join(hand, 'DSC06763-PhotoBridge-v1.jpg')) === sha(s.p('out', 'DSC06763-PhotoBridge.jpg')));
check('   working sidecar now holds PhotoBridge\'s settings (S2)', readFileSync(path.join(hand, 'work/DSC06763.xmp'), 'utf-8') === new Session(s.file).xml);
const rec = J('PhotoBridge Masters/Slides/DSC06763/dt-slide/record.json');
check('   record in PhotoBridge Masters/Slides with original, files and approval', existsSync(rec) && (() => { const x = JSON.parse(readFileSync(rec, 'utf-8')); return x.original.path === J('Slides/Scans/TB/DSC06763.ARW') && x.approval.code === 'K7Q2' && x.files.length === 4; })(), existsSync(rec) ? readFileSync(rec, 'utf-8').slice(0, 300) : 'missing');
check('   no partial files or folders left', !tree(TED).some((f) => f.includes('.photobridge-partial')));
check('   earlier finished edit untouched', readFileSync(path.join(hand, 'DSC06763-Restored-v1.jpg'), 'utf-8') === 'an earlier finished edit');
a = await attempt(() => new Session(s.file).deliver('K7Q2')); check('delivering again: refused', !a.ok && /already delivered/.test(a.t), a.t);

// 3. A second slide session: names taken, and a sidecar someone else changed.
put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml.replace('crs:HasCrop=', 'crs:Exposure2012="+0.40"\n    crs:HasCrop=')); // as after a delivery with edits
r = start('dt-slide2', 'slide', J('Slides/Hand Edits/TB/work/DSC06763.ARW'));
check('a sidecar that is no longer SlideScan\'s starting one is refused at start', !r.ok && /more than SlideScan/.test(r.out), r.out.trim().split('\n').at(-1));
put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml);
r = start('dt-slide3', 'slide', J('Slides/Hand Edits/TB/work/DSC06763.ARW')); check('third slide session starts after resetting the sidecar', r.ok, r.out.trim().split('\n').at(-1));
let s3 = fake('dt-slide3', 'slide'); appendFileSync(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), '<!-- Ted in Camera Raw -->');
a = await attempt(() => s3.deliver('K7Q2'));
check('names taken: next versions used, nothing overwritten', a.ok && existsSync(path.join(hand, 'DSC06763-PhotoBridge-v2.jpg')) && existsSync(path.join(hand, 'DSC06763-PhotoBridge-v2.psd')) && readFileSync(path.join(hand, 'DSC06763-PhotoBridge.psd'), 'utf-8') === 'stand-in PSD for dt-slide', a.t);
check('sidecar changed by someone else: not written, and said so (S2)', /did not write to it/.test(a.t) && readFileSync(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), 'utf-8').endsWith('<!-- Ted in Camera Raw -->'));

// 4. The photo: master archived first, JPEG last, under a name the Edit Queue matches to the right photo.
let p = fake('dt-photo', 'photo');
const ret = J('Edit/Exported TIFFs'); chmodSync(ret, 0o555);
const readOnly = (() => { try { writeFileSync(path.join(ret, '.probe'), ''); rmSync(path.join(ret, '.probe')); return false; } catch { return true; } })();
if (readOnly) {
  a = await attempt(() => p.deliver('K7Q2')); chmodSync(ret, 0o755);
  check('failure partway (return folder not writable): stops, lists exactly what was written', !a.ok && /Delivery stopped/.test(a.t) && /master PSD: .*PhotoBridge Masters/.test(a.t) && /left in place/.test(a.t), a.t);
  check('   no JPEG appeared for Import', !readdirSync(ret).some((f) => /photobridge/.test(f)));
} else { chmodSync(ret, 0o755); console.log('SKIP  failure partway: this file system has no permissions (exFAT), so a folder cannot be made read-only; the disk-full and crash tests in failure-test.ts cover a failure partway'); }
rmSync(J('PhotoBridge Masters/Digital Photos'), { recursive: true, force: true }); p = fake('dt-photo', 'photo');
const away = `${TED}-disconnected`; execFileSync('mv', [TED, away]);
a = await attempt(() => p.deliver('K7Q2')); execFileSync('mv', [away, TED]);
check('drive not connected: refused before writing anything, original "cannot be verified"', !a.ok && /Nothing was delivered/.test(a.t) && /cannot be verified/.test(a.t) && !existsSync(J('PhotoBridge Masters/Digital Photos')), a.t);
p = new Session(p.file);
a = await attempt(() => p.deliver('K7Q2')); check('photo delivered', a.ok, a.t);
const jpgName = `${W}_edited_photobridge.jpg`;
check('   JPEG in Exported TIFFs; master PSD, settings and record in PhotoBridge Masters', existsSync(path.join(ret, jpgName)) && ['IMG_7171__tdg0f1023d0-PhotoBridge.psd', `${W}.xmp`, 'record.json'].every((f) => existsSync(J(`PhotoBridge Masters/Digital Photos/${W}/dt-photo/${f}`))), tree(J('PhotoBridge Masters')).join(', '));
const m = matchEditedFilename(jpgName, manifestEntries); check('   Tedography\'s own matcher pairs the JPEG with the exported photo', m.kind === 'matched' && m.entry.sourceAssetId === 'a1', JSON.stringify(m).slice(0, 200));
check('   the earlier returned edit untouched', readFileSync(path.join(ret, `${W}_edited.tif`), 'utf-8') === 'an earlier returned edit');
check('   original verified unchanged in the record', JSON.parse(readFileSync(J(`PhotoBridge Masters/Digital Photos/${W}/dt-photo/record.json`), 'utf-8')).protectedFilesAtDelivery[0].startsWith('Original'));

// 5. No edit needed.
start('dt-noedit', 'photo', J(`Edit/Active Edits/${W}.HEIC`)); const n = new Session(path.join(T, 'dt-noedit', 'state.json'));
const retBefore = readdirSync(ret).join('|');
a = await attempt(() => n.closeWithoutDelivery('no_edit', 'already looks right')); check('no edit: closed, nothing delivered', a.ok && readdirSync(ret).join('|') === retBefore, a.t);
a = await attempt(() => new Session(n.file).requestDelivery()); check('   and nothing can be delivered from it afterwards', !a.ok && /closed without delivery/.test(a.t), a.t);

// 6. Originals and the real sessions.
check('library originals unchanged', sha(J('Media/Trip/IMG_7171.HEIC')) === sha(path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC')) && sha(J('Slides/Scans/TB/DSC06763.ARW')) === sha(path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW')));
check('the real active session is unchanged', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realActive);
rmSync(BASE, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
