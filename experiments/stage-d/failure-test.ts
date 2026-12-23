// Pilot step 5: controlled failure tests, on disposable copies in ~/PhotoBridgeTrials/failure-tests (removed at the end).
// Covers what earlier tests did not: a process killed mid-delivery, a full disk, the Edit Queue pairing the working name with
// another photo, an original changed after the code, a PSD saved by hand after the code, cancellation and restart with a code
// pending, and failed checks issuing no code. A 3 MB exFAT disk image (ShMedia's file system) is created and mounted at a folder inside the test tree, then removed.
//   npx tsx failure-test.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(process.env.PB_TEST_VOLUME ?? path.join(HOME, 'PhotoBridgeTrials'), 'failure-tests');
// PB_TEST_VOLUME: run on another file system, for example an exFAT image like ShMedia.
process.env.STAGE_D_DIR = path.join(BASE, 'trials'); const TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
const { Session, sha } = await import('./session.ts');

// Child mode: deliver one session (used to kill the process partway).
if (process.argv[2] === 'child') { try { console.log(await new Session(process.argv[3]!).deliver('K7Q2')); } catch (e) { console.log((e as Error).message); } process.exit(0); }

rmSync(BASE, { recursive: true, force: true }); mkdirSync(process.env.STAGE_D_DIR, { recursive: true });
const { matchEditedFilename, isIgnoredFolderFile } = await import('/Users/tedshaffer/src/tedography/apps/api/src/editQueue/editedFilenameMatch.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 400)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); if (existsSync(from)) { copyFileSync(from, f); chmodSync(f, 0o644); } else writeFileSync(f, from); };
const start = (...a: string[]) => execFileSync('npx', ['tsx', 'start.ts', ...a], { encoding: 'utf-8', stdio: 'pipe' });
const attempt = async (f: () => Promise<string> | string) => { try { return { ok: true, t: await f() }; } catch (e) { return { ok: false, t: (e as Error).message }; } };
const tree = (d: string): string[] => existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? tree(path.join(d, e.name)).map((x) => `${e.name}/${x}`) : [e.name]).sort() : [];
const realJpg = (n: string) => { const d = path.join(REAL, n, 'out'); return path.join(d, readdirSync(d).filter((f) => f.endsWith('.jpg')).sort().at(-1)!); };
const d9 = new Session(path.join(REAL, 'dsc06763-d9/state.json'));
const W = 'IMG_7171__tdg0f1023d0', MANIFEST = { exportedAt: 'x', entries: [{ sourceAssetId: 'a1', originalFilename: 'IMG_7171.HEIC', originalBasename: 'IMG_7171', note: '', exportedFilename: `${W}.HEIC` }] };
put(J('Slides/Scans/TB/DSC06763.ARW'), path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.ARW'), J('Slides/Scans/TB/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml);
put(J('Media/Trip/IMG_7171.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'));
put(J(`Edit/Active Edits/${W}.HEIC`), J('Media/Trip/IMG_7171.HEIC'));
put(J('Edit/manifest.json'), JSON.stringify(MANIFEST)); mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
/** A session with stand-in approved files and code K7Q2, as request_delivery would leave it. */
const ready = (name: string, kind: 'slide' | 'photo') => {
  start(name, kind, kind === 'slide' ? J('Slides/Hand Edits/TB/work/DSC06763.ARW') : J(`Edit/Active Edits/${W}.HEIC`));
  const file = path.join(process.env.STAGE_D_DIR!, name, 'state.json'), s = new Session(file);
  put(s.p('out', `${s.s.stem}-PhotoBridge.jpg`), realJpg(kind === 'slide' ? 'dsc06763-d9' : 'img7171-d10'));
  put(s.p('work', `${s.s.stem}-PhotoBridge.psd`), `stand-in PSD for ${name}`);
  s.s.pending = { code: 'K7Q2', jpg: s.p('out', `${s.s.stem}-PhotoBridge.jpg`), jpgSha: sha(s.p('out', `${s.s.stem}-PhotoBridge.jpg`)), psd: s.p('work', `${s.s.stem}-PhotoBridge.psd`), psdSha: sha(s.p('work', `${s.s.stem}-PhotoBridge.psd`)), rev: s.s.rev, psState: null, at: new Date().toISOString() };
  s.save(); return file;
};
const resetSidecar = () => put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml);
const ret = J('Edit/Exported TIFFs');

// 1. The process dies partway through a delivery.
let f = ready('f-crash-photo', 'photo');
let c = spawnSync('npx', ['tsx', 'failure-test.ts', 'child', f], { encoding: 'utf-8', env: { ...process.env, PB_TEST_CRASH_AFTER: '1' } });
const crashed = new Session(f).s;
check('photo: killed after the first file: the journal lists exactly the master PSD', c.signal === 'SIGKILL' || c.status !== 0 ? crashed.delivering?.placed.length === 1 && crashed.delivering.placed[0]!.role === 'master PSD' : false, `${c.signal ?? c.status} ${JSON.stringify(crashed.delivering?.placed.map((p) => p.role))}`);
check('   no JPEG reached Exported TIFFs, so Import sees nothing', !readdirSync(ret).some((n) => /photobridge/i.test(n)), readdirSync(ret).join(', '));
check('   no partial files left behind', !tree(TED).some((n) => n.includes('.photobridge-partial/')));
let a = await attempt(() => new Session(f).deliver('K7Q2'));
check('   retrying is refused and says what was written; nothing more is written', !a.ok && /did not finish/.test(a.t) && /master PSD: .*PhotoBridge Masters/.test(a.t) && tree(J('PhotoBridge Masters')).length === 1, a.t);
a = await attempt(() => new Session(f).requestDelivery()); check('   and no new code can be issued from that session', !a.ok && /did not finish/.test(a.t));
resetSidecar(); f = ready('f-crash-slide', 'slide');
c = spawnSync('npx', ['tsx', 'failure-test.ts', 'child', f], { encoding: 'utf-8', env: { ...process.env, PB_TEST_CRASH_AFTER: '2' } });
const cs = new Session(f).s;
check('slide: killed after PSD and JPEG: journal lists both, and both are complete', cs.delivering?.placed.length === 2 && cs.delivering.placed.every((p) => existsSync(p.path) && sha(p.path) === p.sha), JSON.stringify(cs.delivering?.placed.map((p) => path.basename(p.path))));
check('   the working sidecar was not yet changed', readFileSync(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), 'utf-8') === d9.s.slideScanXml);

// 2. A stale partial folder from a crash mid-copy is invisible to Tedography and doesn't block delivery.
mkdirSync(path.join(ret, '.photobridge-partial'), { recursive: true }); writeFileSync(path.join(ret, '.photobridge-partial', `123-${W}_edited_photobridge.jpg`), 'half a file');
check('a stale .photobridge-partial folder is ignored by Tedography\'s Edit Queue', isIgnoredFolderFile('.photobridge-partial') && matchEditedFilename('.photobridge-partial', MANIFEST.entries as any).kind === 'ignored');
rmSync(J('PhotoBridge Masters'), { recursive: true, force: true });
f = ready('f-stale', 'photo'); a = await attempt(() => new Session(f).deliver('K7Q2'));
check('   a later delivery still works, and the stale file is left for Claude Code to remove', a.ok && existsSync(path.join(ret, `${W}_edited_photobridge.jpg`)) && existsSync(path.join(ret, '.photobridge-partial', `123-${W}_edited_photobridge.jpg`)), a.t);
rmSync(path.join(ret, '.photobridge-partial'), { recursive: true }); rmSync(path.join(ret, `${W}_edited_photobridge.jpg`));

// 2b. Placing onto a name that already exists (for example, created by something else after the free name was chosen).
{ const { place } = await import('./delivery.ts'); const d = J('Slides/Hand Edits/TB'), x = path.join(d, 'taken.jpg'); writeFileSync(x, 'someone else\'s file');
  const r = await attempt(() => place('finished JPEG', realJpg('dsc06763-d9'), d, 'taken.jpg').path);
  check('placing onto an existing name is refused, and the existing file is untouched', !r.ok && /EEXIST/.test(r.t) && readFileSync(x, 'utf-8') === "someone else's file", r.t);
  check('   no placeholder or partial file left behind', !existsSync(path.join(d, '.photobridge-partial')), tree(d).join(', '));
  rmSync(x); }

// 3. The disk fills during the JPEG copy.
const dmg = path.join(BASE, 'small.dmg');
execFileSync('hdiutil', ['create', '-size', '3m', '-fs', 'ExFAT', '-volname', 'pbfull', '-quiet', dmg]);
rmSync(ret, { recursive: true }); mkdirSync(ret);
let mounted = true; try { execFileSync('hdiutil', ['attach', '-nobrowse', '-quiet', '-mountpoint', ret, dmg]); } catch { mounted = false; console.log('SKIP  disk full: a disk image cannot be mounted inside this volume; run without PB_TEST_VOLUME (the small disk itself is exFAT)'); }
if (mounted) try {
  rmSync(J('PhotoBridge Masters'), { recursive: true, force: true }); f = ready('f-full', 'photo');
  a = await attempt(() => new Session(f).deliver('K7Q2'));
  const vis = readdirSync(ret).filter((n) => !n.startsWith('.'));
  check('disk full during the JPEG copy: stops, lists the master and settings already written', !a.ok && /Delivery stopped/.test(a.t) && /master PSD/.test(a.t) && /Camera Raw settings/.test(a.t), a.t);
  check('   no JPEG, whole or partial, visible to Import', vis.length === 0 && !existsSync(path.join(ret, '.photobridge-partial')), readdirSync(ret).join(', '));
  check('   journal kept: a retry is refused', /did not finish/.test((await attempt(() => new Session(f).deliver('K7Q2'))).t));
} finally { execFileSync('hdiutil', ['detach', '-quiet', ret]); }
else rmSync(J('PhotoBridge Masters'), { recursive: true, force: true });

// 4. Identity and originals change after the code.
rmSync(J('PhotoBridge Masters'), { recursive: true, force: true });
const before = () => JSON.stringify([tree(ret), tree(J('PhotoBridge Masters'))]);
f = ready('f-identity', 'photo'); let b0 = before();
put(J('Edit/manifest.json'), JSON.stringify({ ...MANIFEST, entries: [{ ...MANIFEST.entries[0], sourceAssetId: 'someone-else' }] }));
a = await attempt(() => new Session(f).deliver('K7Q2')); check('the Edit Queue now pairs the working name with another photo: refused, nothing written', !a.ok && /different photo/.test(a.t) && before() === b0, a.t);
rmSync(J('Edit/manifest.json'));
a = await attempt(() => new Session(f).deliver('K7Q2')); check('the Edit Queue manifest is missing: refused, nothing written', !a.ok && /no longer lists/.test(a.t) && before() === b0, a.t);
put(J('Edit/manifest.json'), JSON.stringify(MANIFEST));
const orig = J('Media/Trip/IMG_7171.HEIC'), keep = readFileSync(orig); appendFileSync(orig, '!');
a = await attempt(() => new Session(f).deliver('K7Q2')); check('the original changed after the code: refused, nothing written', !a.ok && /original .* has changed/.test(a.t) && before() === b0, a.t);
writeFileSync(orig, keep);
const s = new Session(f); appendFileSync(s.s.pending!.psd!, ' saved by hand');
a = await attempt(() => s.deliver('K7Q2')); check('the PSD saved by hand after the code: refused, code cancelled', !a.ok && /the PSD changed/.test(a.t) && new Session(f).s.pending === null && before() === b0, a.t);

// 5. Cancellation and restart with a code pending.
f = ready('f-cancel', 'photo'); new Session(f).closeWithoutDelivery('cancelled', 'Ted changed his mind');
a = await attempt(() => new Session(f).deliver('K7Q2')); check('cancelled after the code was issued: the code no longer delivers', !a.ok && /closed without delivery/.test(a.t));
f = ready('f-restart', 'photo'); // a new Session object from the saved state is what a service restart gives
a = await attempt(() => new Session(f).deliver('K7Q2')); check('after a service restart, an unchanged approved delivery still goes through', a.ok && existsSync(path.join(ret, `${W}_edited_photobridge.jpg`)), a.t);

// 6. Failed checks: no code.
f = ready('f-checks', 'photo'); const k = new Session(f); k.s.pending = null; k.save();
(k as any).currentDoc = async () => ({ docId: 1 });
(k as any).saveAndExport = async () => ({ jpg: k.p('out', `${k.s.stem}-PhotoBridge.jpg`), psd: null, report: 'Metadata: …\nPROBLEM: orientation: the JPEG is portrait with orientation tag 6' });
a = await attempt(() => k.requestDelivery()); check('a check reports a PROBLEM: no approval code issued', !a.ok && /no approval code was issued/.test(a.t) && new Session(f).s.pending === null, a.t);

check('library originals unchanged at the end', sha(J('Media/Trip/IMG_7171.HEIC')) === sha(path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC')) && sha(J('Slides/Scans/TB/DSC06763.ARW')) === sha(path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW')));
rmSync(BASE, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
