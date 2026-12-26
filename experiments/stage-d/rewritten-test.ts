// Exported copies that Lightroom has written into (original.ts), in a disposable tree (~/PhotoBridgeTrials/rewritten-tests). No Photoshop.
//   npx tsx rewritten-test.ts       flat-test.ts takes one such JPEG all the way through Photoshop to a verified import.
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const HOME = process.env.HOME!, SRC = path.join(HOME, 'PhotoBridgeTrials/format-probe'), BASE = path.join(HOME, 'PhotoBridgeTrials/rewritten-tests');
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { sha, Session } = await import('./session.ts'), { waitingItems, describeWaiting, resolve, startSession } = await import('./sitting.ts'), { samePicture } = await import('./original.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' && !ok ? `  (${String(info).slice(0, 900)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const heic = path.join(HOME, 'PhotoBridgeTrials/stage-d/img7171-d10/work/IMG_7171.HEIC'), jpg = path.join(SRC, 'src.jpg'), tif = path.join(SRC, 'src.tif');
const lightroom = (f: string, exposure = '+2.00') => execFileSync('/usr/local/bin/exiftool', ['-q', '-overwrite_original', `-XMP-crs:Exposure2012=${exposure}`, '-XMP-crs:HasSettings=True', '-XMP-dc:Description=Lightroom', f]);
const other = path.join(BASE, 'other.jpg'); execFileSync('magick', [jpg, '-resize', '50%', other]); const otherHeic = path.join(BASE, 'other.heic'); execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', other, '--out', otherHeic], { stdio: 'ignore' });
const reencoded = path.join(BASE, 're.jpg'); execFileSync('magick', [jpg, '-quality', '90', reencoded]);

const A = (n: string) => J('Edit/Active Edits', n), files: Record<string, string> = { 'JPG1.jpg': jpg, 'HEIC1.HEIC': heic, 'TIF1.tif': tif, 'SAVED.jpg': jpg, 'TWICE.jpg': jpg, 'TRASHED.heic': heic, 'GONE.jpg': jpg, 'SAME.jpg': jpg };
for (const [n, f] of Object.entries(files)) { put(J('Media/Trip', n), f); put(A(n), f); if (n !== 'SAME.jpg') lightroom(A(n)); }
put(J('Media/Other', 'JPG1.jpg'), other); put(J('Media/Other', 'HEIC1.HEIC'), otherHeic);             // same name, another picture
put(A('SAVED.jpg'), reencoded);                                                                          // the picture itself saved again
put(J('Media/Other', 'TWICE.jpg'), jpg); put(J('Media/Trash/Old', 'TRASHED.heic'), heic);
unlinkSync(J('Media/Trip', 'GONE.jpg')); put(J('Media/Trash/Old', 'GONE.jpg'), jpg);                    // only in Trash
mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ entries: Object.keys(files).map((n) => ({ sourceAssetId: `asset-${n}`, originalFilename: n, originalBasename: path.parse(n).name, note: '', exportedFilename: n })) }));
const tree = () => execFileSync('/bin/sh', ['-c', 'find "$0" -type f -print0 | sort -z | xargs -0 shasum -a 256', TED], { encoding: 'utf-8' }), before = tree();
const item = (n: string) => waitingItems().find((w) => w.name === n)!, refused = (n: string) => { try { resolve(n); return ''; } catch (e) { return (e as Error).message; } };

check('same picture, other metadata: recognized for JPEG, HEIC and TIFF', ['JPG1.jpg', 'HEIC1.HEIC', 'TIF1.tif'].every((n) => sha(A(n)) !== sha(J('Media/Trip', n)) && samePicture(A(n), J('Media/Trip', n))));
check('another picture, a re-saved picture, and a broken file are not the same', !samePicture(jpg, other) && !samePicture(jpg, reencoded) && !samePicture(heic, otherHeic) && (() => { const b = path.join(BASE, 'b.jpg'), c = path.join(BASE, 'c.jpg'); writeFileSync(b, 'x'); writeFileSync(c, 'y'); return !samePicture(b, c); })());
check('one damaged byte in the picture is noticed', (() => { const d = path.join(BASE, 'd.jpg'), x = readFileSync(jpg); x[x.length >> 1]! ^= 1; writeFileSync(d, x); return !samePicture(jpg, d); })());
for (const n of ['JPG1', 'HEIC1', 'TIF1', 'TRASHED']) check(`${n}: can start, and says Lightroom has written into it`, item(n).supported && !!item(n).rewritten, item(n).why);
check('SAME: an untouched export works as before', item('SAME').supported && !item('SAME').rewritten);
check('list_waiting tells ChatGPT', /JPG1 \(photo[^\n]*Lightroom has written its settings[^\n]*untouched original/.test(describeWaiting(null)) && !/- SAME \([^\n]*Lightroom/.test(describeWaiting(null)));
check('SAVED: a picture saved again is refused, and the advice is right', /none with this picture/.test(refused('SAVED')) && /move SAVED\.jpg out of Active Edits/.test(refused('SAVED')), refused('SAVED'));
check('TWICE: two originals with this picture are refused, both named', /2 files with the same picture/.test(refused('TWICE')) && /Trip\/TWICE/.test(refused('TWICE')) && /Other\/TWICE/.test(refused('TWICE')), refused('TWICE'));
check('GONE: an original only in Trash is refused', !!refused('GONE'), refused('GONE'));
for (const [n, f] of [['TWICE', 'TWICE.jpg'], ['SAVED', 'SAVED.jpg']] as const) { let e = ''; try { await startSession({ ...item(n), supported: true }, `direct-${n.toLowerCase()}`); } catch (x) { e = (x as Error).message; } check(`${n}: start.ts itself refuses too`, /holding the export's picture/.test(e) && !existsSync(path.join(T, `direct-${n.toLowerCase()}`)), `${f} ${e}`); }

for (const [n, f] of [['JPG1', 'JPG1.jpg'], ['HEIC1', 'HEIC1.HEIC'], ['TIF1', 'TIF1.tif'], ['TRASHED', 'TRASHED.heic'], ['SAME', 'SAME.jpg']] as const) {
  const o = J('Media/Trip', f), orig = sha(o), mine = sha(A(f)), name = `s-${n.toLowerCase()}`, says = await startSession(item(n), name), file = path.join(T, name, 'state.json'), s = JSON.parse(readFileSync(file, 'utf-8'));
  check(`${n}: the session is made from the untouched original`, s.source === o && s.sourceSha === orig && sha(s.exact ?? s.arw) === orig && s.prepared === A(f) && s.stem === n, JSON.stringify(s).slice(0, 600));
  check(`${n}: the exported copy's own fingerprint is kept only when it differs`, n === 'SAME' ? s.preparedSha === undefined : s.preparedSha === mine && mine !== orig);
  check(`${n}: no Lightroom settings in the session's picture`, !/Lightroom\n|^\+?2/m.test(execFileSync('/usr/local/bin/exiftool', ['-s3', '-XMP-dc:Description', '-XMP-crs:Exposure2012', s.arw], { encoding: 'utf-8' })) && /Lightroom\n\+?2/.test(execFileSync('/usr/local/bin/exiftool', ['-s3', '-XMP-dc:Description', '-XMP-crs:Exposure2012', J('Edit/Active Edits', f)], { encoding: 'utf-8' })) === (n !== 'SAME'));
  check(`${n}: ${n === 'SAME' ? 'no message' : 'ChatGPT is told'}`, /none of Ted's Lightroom adjustments/.test(says) === (n !== 'SAME'), says);
  const v = await new Session(file).verify(); check(`${n}: verify finds the original and the copy unchanged`, /Original \([^\n]*unchanged/.test(v) && !/PROBLEM: (the original|the source copy|the session)/.test(v), v);
  check(`${n}: its session is found again`, item(n).sessions.map((k) => k.name).join() === name);
}
// Safeguards afterwards: Lightroom writes into the copies again once their pictures are delivered; they must not start a second time.
for (const n of ['jpg1', 'heic1', 'same']) { const f = path.join(T, `s-${n}`, 'state.json'), s = JSON.parse(readFileSync(f, 'utf-8')); s.delivered = { at: new Date().toISOString(), code: 'TEST', files: [], record: '' }; writeFileSync(f, JSON.stringify(s)); }
check('the originals, copies and everything else in Tedography\'s folders are unchanged', tree() === before);
lightroom(A('HEIC1.HEIC'), '-1.00'); lightroom(A('SAME.jpg'));
for (const n of ['JPG1', 'HEIC1', 'SAME']) check(`${n}: delivered, so not started again${n === 'JPG1' ? '' : ', even after Lightroom wrote into it since'}`, /already delivered/.test(refused(n)), refused(n));
{ const f = path.join(T, 's-tif1', 'state.json'), o = J('Media/Trip/TIF1.tif'), keep = readFileSync(o); appendFileSync(o, '!'); const v = await new Session(f).verify(); check('a changed original is still a problem', /PROBLEM: the original/.test(v), v); writeFileSync(o, keep); }
check('nothing was added to Media', readdirSync(J('Media/Trip')).length === Object.keys(files).length - 1);
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
