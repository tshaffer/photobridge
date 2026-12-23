// Tests the pilot's verification fixes (2026-12-20): slide metadata and orientation, each picture's own original, and its existing
// finished edits. Real sessions are only read (their state is copied first); everything changed is a disposable copy in
// ~/PhotoBridgeTrials/verify-tests, removed at the end.   npx tsx verify-test.ts
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/verify-tests'));
rmSync(T, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { Session, sha } = await import('./session.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 400)})` : ''}`); };
const realActive = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const realHashes = ['dsc06763-d9', 'img7171-d10'].map((n) => sha(path.join(REAL, n, 'state.json')));
/** A real session, read through a copy of its state so nothing of it can be written. */
const readOnly = (n: string) => { const f = path.join(T, `${n}.state.json`); copyFileSync(path.join(REAL, n, 'state.json'), f); return new Session(f); };
const latestJpg = (n: string) => { const d = path.join(REAL, n, 'out'); return path.join(d, readdirSync(d).filter((f) => f.endsWith('.jpg')).sort().at(-1)!); };
const exif = (f: string, ...a: string[]) => execFileSync('/usr/local/bin/exiftool', ['-n', '-q', '-overwrite_original', ...a, f]);
const has = (l: string[], re: RegExp) => l.some((x) => re.test(x));

// 1. Finished sessions, read only: no false alarms.
const d9 = readOnly('dsc06763-d9'), d10 = readOnly('img7171-d10');
let l = await d9.checkMetadata(latestJpg('dsc06763-d9'));
check('slide DSC06763: metadata matches, no problem', !has(l, /PROBLEM/) && /^Metadata: \d+ tags match/.test(l[0]!), l.join(' | '));
check('slide DSC06763: dates reported as the camera clock', has(l, /camera's clock/));
check('slide DSC06763: upright once', has(l, /^Orientation: upright once/));
l = await d10.checkMetadata(latestJpg('img7171-d10'));
check('photo IMG_7171: metadata and orientation, no problem, no slide note', !has(l, /PROBLEM/) && !has(l, /camera's clock/) && has(l, /GPSLatitude/), l.join(' | '));
l = d9.checkOriginals(); check('DSC06763: own original verified unchanged', /^Original \(\/Volumes\/ShMedia\/Tedography\/Slides\/Scans\/TBatch-10\/DSC06763\.ARW\): unchanged/.test(l[0]!), l.join(' | '));
check('DSC06763: older session says finished edits were not fingerprinted, without claiming they are unchanged', /not fingerprinted/.test(l[1]!));
l = d10.checkOriginals(); check('IMG_7171: own original verified unchanged', /^Original .*IMG_7171\.HEIC\): unchanged/.test(l[0]!), l[0]);
l = readOnly('dsc02703-d1').checkOriginals(); check('session 1 (no original recorded): a problem, never "unchanged"', /^PROBLEM: .*cannot be verified/.test(l[0]!), l[0]);

// 2. Metadata faults on disposable copies of the slide's JPEG.
const tmpJ = path.join(T, 'x.jpg');
for (const [label, args, re] of [
  ['date removed', ['-DateTimeOriginal='], /DateTimeOriginal missing/],
  ['camera model changed', ['-Model=Other'], /Model changed/],
  ['location added that the slide never had', ['-GPSLatitude=40.1', '-GPSLatitudeRef=N'], /GPSLatitude added/],
  ['orientation tag 6 left in', ['-Orientation=6'], /PROBLEM: orientation/]] as Array<[string, string[], RegExp]>) {
  copyFileSync(latestJpg('dsc06763-d9'), tmpJ); exif(tmpJ, ...args); const b = await d9.checkMetadata(tmpJ); check(`slide JPEG, ${label}: caught`, has(b, re), b.join(' | '));
}
copyFileSync(latestJpg('dsc06763-d9'), tmpJ); exif(tmpJ, '-all='); l = await d9.checkMetadata(tmpJ); check('slide JPEG with all metadata stripped: caught as missing', /PROBLEM: metadata.*missing/.test(l[0]!), l[0]);

// 3. Setup on disposable copies laid out like Tedography: finished edits found, near-names left alone.
const media = path.join(T, 'Media/Trip'), heic = path.join(media, 'IMG_7171.HEIC');
mkdirSync(media, { recursive: true }); copyFileSync(path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'), heic); chmodSync(heic, 0o644);
for (const n of ['IMG_7171-Edit.jpg', 'IMG_7171__tdgA1B2_edited.tif', 'IMG_71710.HEIC', 'IMG_7172.HEIC']) writeFileSync(path.join(media, n), `disposable ${n}`);
const extra = path.join(T, 'Elsewhere'); mkdirSync(extra); writeFileSync(path.join(extra, 'IMG_7171 print.jpg'), 'x'); writeFileSync(path.join(extra, 'other.jpg'), 'x');
const setup = (...a: string[]) => { try { return { ok: true, out: execFileSync('npx', ['tsx', 'setup.ts', ...a], { encoding: 'utf-8', stdio: 'pipe' }) }; } catch (e: any) { return { ok: false, out: `${e.stdout}${e.stderr}` }; } };
let r = setup('vt-photo', '--source', heic, '--protect', extra);
const st = (n: string) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const names = (n: string) => (st(n).protect ?? []).map((p: any) => path.basename(p.path)).sort().join(', ');
check('photo setup: finished edits beside it and in the folder given, not near-names or the original', r.ok && names('vt-photo') === 'IMG_7171 print.jpg, IMG_7171-Edit.jpg, IMG_7171__tdgA1B2_edited.tif', r.ok ? names('vt-photo') : r.out);
check('photo setup: original fingerprint recorded', r.ok && st('vt-photo').sourceSha === sha(heic));
r = setup('vt-missing', '--source', heic, '--protect', path.join(T, 'nope')); check('setup refuses a --protect path that does not exist', !r.ok && /not found/.test(r.out) && !existsSync(path.join(T, 'vt-missing')), r.out.trim());

let s = new Session(path.join(T, 'vt-photo', 'state.json')); l = s.checkOriginals();
check('nothing touched: original and all 3 finished edits unchanged', /^Original .*: unchanged/.test(l[0]!) && /all 3 unchanged/.test(l[1]!), l.join(' | '));
appendFileSync(path.join(media, 'IMG_7171-Edit.jpg'), '!'); l = s.checkOriginals(); check('a finished edit changed: caught by name', /PROBLEM: existing finished edits: IMG_7171-Edit\.jpg changed/.test(l[1]!), l[1]);
rmSync(path.join(media, 'IMG_7171__tdgA1B2_edited.tif')); l = s.checkOriginals(); check('a finished edit removed: caught as missing', /IMG_7171__tdgA1B2_edited\.tif missing/.test(l[1]!), l[1]);
appendFileSync(heic, '!'); l = s.checkOriginals(); check('the original changed: caught', /^PROBLEM: the original .* has changed/.test(l[0]!), l[0]);
renameSync(heic, `${heic}.away`); l = s.checkOriginals(); check('the original unreachable (drive not connected): a problem, not "unchanged"', /^PROBLEM: .*not found.*cannot be verified/.test(l[0]!), l[0]);

// 4. A slide: the finished edit in Slides/Hand Edits is found.
const scans = path.join(T, 'Slides/Scans/TB'), hand = path.join(T, 'Slides/Hand Edits/TB'), arw = path.join(scans, 'DSC06763.ARW'), side = path.join(T, 'DSC06763.slidescan.xmp');
mkdirSync(scans, { recursive: true }); mkdirSync(path.join(hand, 'work'), { recursive: true });
copyFileSync(path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'), arw); chmodSync(arw, 0o644); writeFileSync(side, d9.s.slideScanXml);
writeFileSync(path.join(hand, 'DSC06763-T1.jpg'), 'finished'); writeFileSync(path.join(hand, 'work/DSC06763.xmp'), 'sidecar'); writeFileSync(path.join(hand, 'DSC06764-T1.jpg'), 'another slide');
r = setup('vt-slide', '--source', arw, '--sidecar', side);
check('slide setup: its finished edits in Hand Edits found, another slide\'s left alone', r.ok && names('vt-slide') === 'DSC06763-T1.jpg, DSC06763.xmp', r.ok ? names('vt-slide') : r.out);
s = new Session(path.join(T, 'vt-slide', 'state.json')); l = s.checkOriginals(); check('slide: original and finished edits unchanged', /: unchanged/.test(l[0]!) && /all 2 unchanged/.test(l[1]!), l.join(' | '));

// 5. The real sessions were not touched.
check('the real active session is unchanged', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realActive);
check('the real sessions\' state files are unchanged', ['dsc06763-d9', 'img7171-d10'].every((n, i) => sha(path.join(REAL, n, 'state.json')) === realHashes[i]));
rmSync(T, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
