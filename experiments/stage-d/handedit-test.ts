// Tests adjust_in_camera_raw (Ted adjusts the picture in Camera Raw's own window) through PhotoBridge's tools and Photoshop, in a disposable
// tree (~/PhotoBridgeTrials/handedit-tests).   npx tsx handedit-test.ts     Closes only documents inside its own folder.
// The window itself is imitated, so that nothing appears in front of Ted: Photoshop is kept busy for a while, as the window does, and the files
// are changed as Camera Raw 19.1 was seen to change them on 26 December 2026 (docs/STATUS.md).
// npx tsx handedit-test.ts SCAN DEEP   only those pictures
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
sharp.cache(false);
const HOME = process.env.HOME!, TR = path.join(HOME, 'PhotoBridgeTrials'), REAL = path.join(TR, 'stage-d'), BASE = path.join(TR, 'handedit-tests');
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { sha, Session } = await import('./session.ts'), { camera, savedWhere, WINDOW_MARK } = await import('./handedit.ts'), { APP } = await import('./guard.ts'), sc = await import('./sidecar.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, ok ? 200 : 900)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const exiftool = (...a: string[]) => execFileSync('/usr/local/bin/exiftool', ['-q', ...a], { encoding: 'utf-8' });
// Scans name no camera, and for those Camera Raw saves beside the picture instead of in it (img074, 27 December 2026).
const made = path.join(BASE, 'made'); mkdirSync(made, { recursive: true });
for (const e of ['jpg', 'tif']) { put(path.join(made, `scan.${e}`), path.join(TR, `format-probe/src.${e}`)); exiftool('-m', '-overwrite_original', '-MakerNotes:all=', '-IFD0:Make=', '-IFD0:Model=', path.join(made, `scan.${e}`)); }
execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', '-s', 'formatOptions', '90', path.join(TR, 'format-probe/src.jpg'), '--out', path.join(made, 'phone.heic')], { stdio: 'ignore' });
const only = process.argv.slice(2), pics: Record<string, string> = { 'SCAN.jpg': path.join(made, 'scan.jpg'), 'SCANT.tif': path.join(made, 'scan.tif'), 'PHONE.HEIC': path.join(made, 'phone.heic'), 'TURNED.jpg': path.join(TR, 'format-probe/src.jpg'), 'DEEP.tif': path.join(TR, 'format-probe/src.tif'), 'NIKON.NEF': path.join(TR, 'nef-probe/L2.NEF') }, W = (n: string) => n.replace('.', '__tdg0f1023d0.');
for (const [n, f] of Object.entries(pics)) { put(J('Media/Trip', n), f); put(J('Edit/Active Edits', W(n)), f); }
mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: Object.keys(pics).map((n) => ({ sourceAssetId: n, originalFilename: n, originalBasename: path.parse(n).name, note: '', exportedFilename: W(n) })) }));
for (const d of ['Scans/TB', 'Library/TB', 'Hand Edits/TB/work']) put(J('Slides', d, 'DSC06763.ARW'), path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'));
writeFileSync(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), new Session(path.join(REAL, 'dsc06763-d9/state.json')).s.slideScanXml);

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8796, signin: false });
const c = new Client({ name: 'handedit-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); const img = r.content.find((x: any) => x.type === 'image')?.data; return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError, img: img ? Buffer.from(img, 'base64') : null }; };
const state = () => { const a = JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session; return JSON.parse(readFileSync(path.join(T, a, 'state.json'), 'utf-8')); };
const apart = async (a: Buffer, b: Buffer) => { const s = async (x: Buffer) => sharp(x).removeAlpha().resize(400, 400, { fit: 'fill' }).raw().toBuffer(), [p, q] = [await s(a), await s(b)]; return p.reduce((n, v, i) => n + Math.abs(v - q[i]!), 0) / p.length; };

// The imitated window: Photoshop answers nothing until the time is up.
// 7 seconds: PhotoBridge takes the window as open after two questions of 3 seconds without an answer.
let closed: Promise<void> = Promise.resolve(), fronts = 0, seconds = 7, opened = '', noWindow = false;
camera.front = async () => { fronts++; };
camera.open = async (f) => { opened = f; if (noWindow) return; closed = new Promise((z) => execFile('/usr/bin/osascript', ['-e', `tell application "${APP}" to do javascript "$.sleep(${seconds * 1000})"`], () => z())); await new Promise((z) => setTimeout(z, 300)); };
/** Ted changes the settings and clicks Done. */
const done = async (change: (xml: string) => string) => { await closed; const h = state().hand, xml = change(readFileSync(h.xmp, 'utf-8'));
  // Camera Raw's rule, found with its real window: a RAW file, or a HEIC that names no camera maker, is left alone and the settings file written.
  if (!/heic$/i.test(h.file) || !exiftool('-s3', '-IFD0:Make', h.file).trim()) { writeFileSync(h.xmp, sc.setA(xml, 'crs:HasSettings', 'True')); return; }
  // Into the HEIC: the settings in the picture file, the orientation only in its EXIF, no namespace for it, and the settings file deleted.
  const o = sc.getA(xml, 'tiff:Orientation'), into = `${h.file}.in`; writeFileSync(into, `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>\n${sc.delA(xml, 'tiff:Orientation').replace(/\s+xmlns:tiff="[^"]*"/, '')}${' '.repeat(2000)}<?xpacket end="w"?>`);
  exiftool('-overwrite_original', '-n', `-XMP<=${into}`, `-IFD0:Orientation=${o}`, h.file); rmSync(into); rmSync(h.xmp); };
const turnBy = (d: number) => (xml: string) => { const s = state(); sc.setFrame(s.frame ?? sc.SLIDE_FRAME, s.hiddenTurns); return sc.writeCrop(xml, sc.changeGeometry(sc.readCrop(xml, s.orientation0), { straighten: d }).crop); };

let r = await c.listTools(); const tool = r.tools.find((x) => x.name === 'adjust_in_camera_raw'); check('the tool is offered, only for when Ted asks', !!tool && /ONLY when he asks/.test(tool.description!));
const originals = Object.fromEntries([...Object.keys(pics).map((n) => J('Media/Trip', n)), J('Slides/Scans/TB/DSC06763.ARW')].map((f) => [f, sha(f)]));

{ const w = savedWhere, o = { file: 'f', xmp: 'x' }; check('where it saved: goes by which file changed', w(o, { file: 'f', xmp: 'y' }) === 'beside' && w(o, { file: 'g', xmp: null }) === 'inside' && w(o, { file: 'g', xmp: 'x' }) === 'inside' && w(o, { file: 'g', xmp: 'y' }) === 'beside' && w(o, { file: 'f', xmp: null }) === 'nowhere' && w(o, o) === 'nowhere'); }
const attrs = (xml: string) => Object.fromEntries([...xml.replace(/<crs:Look\b[\s\S]*?<\/crs:Look>/g, '').matchAll(/\s(crs:[A-Za-z0-9]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
/** Settings that differ between two settings files, other than those named. */
const alsoChanged = (x: string, y: string, but: string[]) => { const p = attrs(x), q = attrs(y); return Object.keys(p).filter((k) => !but.includes(k.slice(4)) && !(Number(p[k]) === Number(q[k])) && p[k] !== q[k]); };
let a = await call('adjust_in_camera_raw', { step: 'finished' }); check('no picture: refused', a.err, a.t);
for (const n of ['SCAN', 'SCANT', 'PHONE', 'TURNED', 'DEEP', 'NIKON', 'DSC06763'].filter((x) => !only.length || only.includes(x))) {
  console.log(`--- ${n}`); a = await call('start_editing', { name: n }); check('starts', !a.err, a.err ? a.t : ''); if (a.err) continue;
  const heic = !['NIKON', 'DSC06763'].includes(n), full = n === 'TURNED';
  if (full) { a = await call('adjust_in_camera_raw', { step: 'finished' }); check('"finished" before "open" is refused', a.err && /not open for Ted/.test(a.t), a.t); }
  await call('raw_geometry', { straighten_degrees: 2, ...(full ? { rotate: 'cw' } : {}), preview_long_edge: 1000 });
  const s0 = state(), work = sha(s0.arw), before = s0.revisions[s0.rev].xml;
  a = await call('adjust_in_camera_raw', { step: 'open' }); const h = state().hand;
  check('opens on a copy, brought to the front, with the steps for Ted', !a.err && opened === h?.file && h.file !== s0.arw && fronts > 0 && /Crop tool[\s\S]*Angle[\s\S]*Done/.test(a.t), a.err ? a.t : ''); if (a.err) continue; fronts = 0;
  const x = readFileSync(h.xmp, 'utf-8'); check('with the current angle and process version; exposure marked only for a HEIC', sc.readCrop(x, s0.orientation0).angle === sc.readCrop(before, s0.orientation0).angle && sc.getTop(x, 'crs:ProcessVersion') === '15.4' && (sc.getA(x, 'crs:Exposure2012') === WINDOW_MARK) === heic);
  if (full) {
    for (const [t, args] of [['preview_whole', {}], ['raw_geometry', { straighten_degrees: 1 }], ['set_aside_session', {}], ['close_without_delivery', { outcome: 'cancelled', reason: 'x' }], ['start_photoshop_editing', {}]] as const) { a = await call(t, args); check(`   while open, ${t} is refused`, a.err && /Camera Raw is open for Ted/.test(a.t), a.err ? '' : a.t); }
    a = await call('session_status'); check('   while open, the status says so', !a.err && /"camera_raw": "open for Ted/.test(a.t));
    check('   a restarted service knows it is open', new Session(path.join(T, s0.name, 'state.json')).s.hand?.file === h.file);
  }
  await done(turnBy(1.5)); a = await call('adjust_in_camera_raw', { step: 'finished', preview_long_edge: 1000 }); const byTed = a.img, s1 = state();
  check('his angle is taken over and described', !a.err && /was 2\.00° clockwise, now 3\.50° clockwise/.test(a.t) && !/Settings he changed/.test(a.t), a.t);
  check('the marker is gone, the settings are valid XML', sc.getA(s1.revisions[s1.rev].xml, 'crs:Exposure2012') !== WINDOW_MARK && !/Error/.test(exiftool('-validate', '-warning', '-error', s1.xmp)) && !!exiftool('-XMP-tiff:Orientation', s1.xmp));
  check('the session\'s own copy is unchanged; the throwaway is gone', sha(s1.arw) === work && !existsSync(h.file) && !s1.hand);
  a = await call('undo'); check('undo takes his change back as one step', !a.err && state().rev === s0.rev, a.err ? a.t : '');
  a = await call('raw_geometry', { straighten_degrees: 1.5, preview_long_edge: 1000 }); const d = a.img && byTed ? await apart(a.img, byTed) : 99; check('it looks exactly as when PhotoBridge turns it by the same amount', d < 0.3, `${d.toFixed(3)} of 255`);
  await call('adjust_in_camera_raw', { step: 'open' }); await done((q) => sc.setA(sc.setA(q, 'crs:Exposure2012', '+0.50'), 'crs:ConvertToGrayscale', 'True')); a = await call('adjust_in_camera_raw', { step: 'finished', preview_long_edge: 1000 });
  check('other settings are kept and named', !a.err && /exposure \S+( \(default\))? → \+0\.50/.test(a.t) && /Angle: unchanged/.test(a.t), a.t);
  a = await call('raw_set_settings', { contrast: 10, preview_long_edge: 600 }); check('ChatGPT can go on from there, his settings kept', !a.err && sc.getA(state().revisions[state().rev].xml, 'crs:Exposure2012') === '+0.50', a.err ? a.t : '');
  // Back from Photoshop, as with img074: one setting changed by Ted, then several with the crop and angle, then Cancel.
  const now = () => { const q = state(); return q.revisions[q.rev].xml as string; }, tone = heic ? 'warmth' : 'tint', toneKey = heic ? 'crs:IncrementalTemperature' : 'crs:Tint';
  a = await call('raw_set_settings', { noise_reduction: 43, saturation: -4, sharpening: 15, [tone]: 5, preview_long_edge: 600 }); check('settings before Photoshop', !a.err, a.err ? a.t : '');
  a = await call('start_photoshop_editing'); check('   into Photoshop', !a.err, a.err ? a.t : ''); a = await call('return_to_raw', { confirm_discard: true }); check('   and back', !a.err, a.err ? a.t : '');
  let was = now(); await call('adjust_in_camera_raw', { step: 'open' }); await done((q) => sc.setA(q, 'crs:LuminanceSmoothing', '90')); a = await call('adjust_in_camera_raw', { step: 'finished', preview_long_edge: 600 });
  check('returned from Photoshop: his noise reduction is taken over, and nothing else changed', !a.err && /Settings he changed: noise_reduction 43 → 90\./.test(a.t) && /Angle: unchanged/.test(a.t) && !alsoChanged(was, now(), ['LuminanceSmoothing']).length, `${a.t} ${alsoChanged(was, now(), ['LuminanceSmoothing'])}`);
  was = now(); await call('adjust_in_camera_raw', { step: 'open' }); await done((q) => { const s = state(); sc.setFrame(s.frame ?? sc.SLIDE_FRAME, s.hiddenTurns); const x = sc.setA(sc.setA(sc.setA(q, 'crs:Exposure2012', '+0.30'), 'crs:Saturation', '+8'), toneKey, '+12');
    return sc.writeCrop(x, sc.changeGeometry(sc.changeGeometry(sc.readCrop(x, s.orientation0), { straighten: 0.75 }).crop, { insets: { left: 6, bottom: 4 } }).crop); });
  const c0 = sc.displayedSize(sc.readCrop(was, state().orientation0)); a = await call('adjust_in_camera_raw', { step: 'finished', preview_long_edge: 600 }); const c1 = sc.displayedSize(sc.readCrop(now(), state().orientation0));
  check('exposure, color, crop and angle together, the rest kept', !a.err && /exposure .*→ \+0\.30/.test(a.t) && /saturation -4 → \+8/.test(a.t) && new RegExp(`${tone} \\+?5 → \\+12`).test(a.t) && /Angle: was/.test(a.t) && c1.width < c0.width * 0.96 && !alsoChanged(was, now(), ['Exposure2012', 'Saturation', toneKey.slice(4), 'CropTop', 'CropLeft', 'CropBottom', 'CropRight', 'CropAngle']).length, `${a.t} ${alsoChanged(was, now(), ['Exposure2012', 'Saturation', toneKey.slice(4), 'CropTop', 'CropLeft', 'CropBottom', 'CropRight', 'CropAngle'])}`);
  { const rev = state().rev, x = sha(state().xmp); await call('adjust_in_camera_raw', { step: 'open' }); await closed; a = await call('adjust_in_camera_raw', { step: 'finished' }); check('Cancel leaves the picture as it was', !a.err && /changed nothing/.test(a.t) && state().rev === rev && sha(state().xmp) === x && !state().hand && sha(state().arw) === work, a.t); }
  if (full) {
    const rev = state().rev, xmpNow = sha(state().xmp), same = (l: string) => check(`   ${l}: the session is as before`, state().rev === rev && sha(state().xmp) === xmpNow && !state().hand);
    await call('adjust_in_camera_raw', { step: 'open' }); a = await call('adjust_in_camera_raw', { step: 'finished' }); check('Cancel: nothing changed, and said so', !a.err ? /changed nothing/.test(a.t) : /still open/.test(a.t), a.t); await closed; a = state().hand ? await call('adjust_in_camera_raw', { step: 'finished' }) : a; check('   then no change', !a.err && /changed nothing/.test(a.t), a.t); same('Cancel');
    seconds = 20; await call('adjust_in_camera_raw', { step: 'open' }); a = await call('adjust_in_camera_raw', { step: 'finished' }); check('window still open: ask him to close it', a.err && /still open/.test(a.t) && !!state().hand, a.t); seconds = 7;
    await closed; const g = state().hand; rmSync(g.file); rmSync(g.xmp); a = await call('adjust_in_camera_raw', { step: 'finished' }); check('Delete key: the copy went to the Trash, and ChatGPT can say what happened', a.err && /marked for deletion/.test(a.t), a.t); same('Delete');
    await call('adjust_in_camera_raw', { step: 'open' }); await closed; { const q = state().hand; exiftool('-overwrite_original', '-XMP:all=', '-XMP-dc:Title=x', q.file); rmSync(q.xmp); } a = await call('adjust_in_camera_raw', { step: 'finished' }); check('no usable settings: refused, and the copy he worked on is kept', a.err && /could not be taken over/.test(a.t) && existsSync(opened), a.t); same('no settings');
    await call('adjust_in_camera_raw', { step: 'open' }); await done((q) => sc.setA(q, 'crs:CropRight', '1.200000')); a = await call('adjust_in_camera_raw', { step: 'finished' }); check('settings Camera Raw does not render as expected: taken back', a.err && /back as it was before/.test(a.t), a.t); same('bad crop');
    noWindow = true; const doc = camera.open; camera.open = async (f) => { execFileSync('/usr/bin/osascript', ['-e', `tell application "${APP}" to do javascript "app.displayDialogs = DialogModes.NO; app.open(File('${f}'), new CameraRAWOpenOptions()); 1"`]); }; a = await call('adjust_in_camera_raw', { step: 'open' }); camera.open = doc; noWindow = false; check('no window came: closed again and said so', a.err && /without Camera Raw's window/.test(a.t), a.t); same('no window');
    { const w = state(); chmodSync(w.arw, 0o644); const keep = readFileSync(w.arw), xm = readFileSync(w.xmp); exiftool('-overwrite_original', '-XMP-crs:Exposure2012=+1.00', w.arw); rmSync(w.xmp); a = await call('raw_set_settings', { contrast: 5 }); check('the session\'s own HEIC opened in Camera Raw by hand: stopped, not silently undone', a.err && /changed outside PhotoBridge/.test(a.t), a.t); writeFileSync(w.arw, keep); writeFileSync(w.xmp, xm); chmodSync(w.arw, 0o444); }
    a = await call('start_photoshop_editing'); check('into Photoshop', !a.err, a.err ? a.t : ''); a = await call('adjust_in_camera_raw', { step: 'open' }); check('in the Photoshop phase: refused, naming return_to_raw', a.err && /return_to_raw/.test(a.t), a.t);
  }
  if (n === 'NIKON') { const rev = state().rev; await call('adjust_in_camera_raw', { step: 'open' }); await done(turnBy(0.5)); const q = state().hand; writeFileSync(q.file, Buffer.concat([readFileSync(q.file), Buffer.from('x')])); a = await call('adjust_in_camera_raw', { step: 'finished' }); check('a changed RAW copy: nothing taken over, and the session is free again', a.err && /changed the RAW copy itself/.test(a.t) && state().rev === rev && !state().hand, a.t); }
  a = await call('request_delivery'); const code = a.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('the finished picture passes every delivery check', !a.err && !!code && !/PROBLEM/.test(a.t), a.err || !code ? a.t : '');
  if (code && n !== 'DSC06763') { a = await call('deliver', { approval_code: code }); check('delivered', !a.err, a.err ? a.t : ''); } else await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' });
}
check('every original is unchanged, with nothing new beside it', Object.entries(originals).every(([f, h]) => sha(f) === h) && readdirSync(J('Media/Trip')).length === Object.keys(pics).length);
const left = execFileSync('/usr/bin/osascript', ['-e', `tell application "${APP}" to do javascript "var n=0; for (var i=app.documents.length-1;i>=0;i--) { var p=''; try { p=app.documents[i].fullName.fsName } catch(e) {} if (p.indexOf('handedit-tests')>=0) { app.documents[i].close(SaveOptions.DONOTSAVECHANGES); n++; } } n"`], { encoding: 'utf-8' }).trim(); check('no test document left open', left === '0', left);
console.log(`\n${pass} passed, ${fail} failed`); await c.close(); server.close(); process.exit(fail ? 1 : 0);
