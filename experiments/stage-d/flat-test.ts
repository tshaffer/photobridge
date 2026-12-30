// End-to-end test of JPEG and TIFF photographs through PhotoBridge's own tools and Photoshop, in a disposable tree laid out like
// Tedography's (~/PhotoBridgeTrials/flat-tests). Sources are disposable copies in ~/PhotoBridgeTrials/format-probe; odd files are made here.
//   npx tsx flat-test.ts            Closes only documents inside its own folder.
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
sharp.cache(false);
const HOME = process.env.HOME!, SRC = path.join(HOME, 'PhotoBridgeTrials/format-probe'), BASE = path.join(HOME, 'PhotoBridgeTrials/flat-tests');
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { sha, Session } = await import('./session.ts'), { LIMIT, makeEditingCopy } = await import('./flat.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, ok ? 160 : 900)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const mk = (...a: string[]) => execFileSync('magick', a, { stdio: 'ignore' }), exif = (f: string, ...t: string[]) => JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', ...t.map((x) => `-${x}`), f], { encoding: 'utf-8' }))[0];

// Pictures: turned JPEG with dates and camera; 16-bit ProPhoto TIFF; Adobe RGB, black-and-white and mirrored JPEGs; and ones to refuse.
const j = path.join(SRC, 'src.jpg'), at = (n: string) => path.join(BASE, 'made', n); mkdirSync(path.dirname(at('x')), { recursive: true });
mk(j, '-auto-orient', '-resize', '1600x1600', '-profile', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', '-profile', '/System/Library/ColorSync/Profiles/AdobeRGB1998.icc', '-quality', '95', at('adobe.jpg'));
mk(j, '-auto-orient', '-resize', '1601x1201!', '+profile', '*', '-colorspace', 'Gray', '-quality', '95', at('grey.jpeg'));
mk(j, '-auto-orient', '-resize', '1200x1600!', '-flop', '-quality', '95', at('mirror.jpg')); execFileSync('/usr/local/bin/exiftool', ['-q', '-overwrite_original', '-n', '-Orientation=2', at('mirror.jpg')]);
mk(j, '-resize', '400x', '-colorspace', 'CMYK', at('cmyk.jpg')); mk('-size', '200x100', 'xc:#ff000080', at('clear.tif')); mk('-size', '200x100', 'xc:red', 'xc:blue', at('pages.tif')); copyFileSync(j, at('named.tif'));
const pics: Record<string, string> = { LIGHTROOM: at('adobe.jpg'), TURNED: j, DEEP: path.join(SRC, 'src.tif'), ADOBE: at('adobe.jpg'), GREY: at('grey.jpeg'), MIRROR: at('mirror.jpg') }, bad: Record<string, [string, RegExp]> = { CMYK: [at('cmyk.jpg'), /CMYK/], PAGES: [at('pages.tif'), /multi-page/], NAMED: [at('named.tif'), /is a JPEG file, not a TIFF/], CLEAR: [at('clear.tif'), /transparent/] };
const ext = (f: string) => path.extname(f).toUpperCase().replace('JPEG', 'jpeg'), W = (n: string) => `${n}__tdg0f1023d0`, all = { ...pics, ...Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v[0]])) };
for (const [n, f] of Object.entries(all)) { put(J(`Media/Trip/${n}${ext(f)}`), f); put(J(`Edit/Active Edits/${W(n)}${ext(f)}`), f); }
// Lightroom has written its settings into this exported copy (rewritten-test.ts has more of these).
execFileSync('/usr/local/bin/exiftool', ['-q', '-overwrite_original', '-XMP-crs:Exposure2012=+2.00', '-XMP-crs:Saturation=-100', '-XMP-crs:HasSettings=True', J(`Edit/Active Edits/${W('LIGHTROOM')}.JPG`)]);
put(J('Media/Trash/Old/TURNED.JPG'), j); // deleted earlier and imported again: not a second original
mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: Object.entries(all).map(([n, f]) => ({ sourceAssetId: `asset-${n}`, originalFilename: `${n}${ext(f)}`, originalBasename: n, note: '', exportedFilename: `${W(n)}${ext(f)}` })) }));

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8797, signin: false });
const c = new Client({ name: 'flat-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); const img = r.content.find((x: any) => x.type === 'image')?.data; return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError, img: img ? Buffer.from(img, 'base64') : null }; };
// 400 px: smaller, sharp shrinks a JPEG in a shortcut of its own, which alone makes 5 to 7 of 255.
const small = async (b: Buffer | string) => new Uint8Array(await sharp(b).removeAlpha().toColourspace('srgb').resize(400, 400, { fit: 'fill' }).raw().toBuffer());
const apart = async (a: Buffer | string, b: Buffer | string) => { const [p, q] = [await small(a), await small(b)]; return p.reduce((s, v, i) => s + Math.abs(v - q[i]!), 0) / p.length; };
const mean = async (b: Buffer) => (await sharp(b).stats()).channels.slice(0, 3).map((x) => x.mean) as [number, number, number];
const state = () => { const a = JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session; return { name: a, file: path.join(T, a, 'state.json'), s: JSON.parse(readFileSync(path.join(T, a, 'state.json'), 'utf-8')) }; };

let r = await call('list_waiting');
check('list_waiting: every JPEG and TIFF can be started', Object.keys(pics).every((n) => new RegExp(`- ${n} \\(photo`).test(r.t)), r.t);
check('list_waiting: CMYK, multi-page and misnamed files are listed as can\'t start, with the reason', ['CMYK', 'PAGES', 'NAMED'].every((n) => new RegExp(`Can't be started:[^]*${n}__tdg[^\\n]*${bad[n]![1].source}`).test(r.t)), r.t);
for (const [n, [, why]] of Object.entries(bad)) { const before = readdirSync(T).length; r = await call('start_editing', { name: n }); check(`refused: ${n}`, r.err && why.test(r.t), r.t); check('   and nothing is left behind', readdirSync(T).filter((x) => x !== 'log').length === readdirSync(T).filter((x) => x !== 'log' && x !== 'active.json').length && readdirSync(T).length <= before + 1); }
{ const was = LIMIT.mean; LIMIT.mean = 0.0001; let e = ''; try { await makeEditingCopy(j, at('strict.heic')); } catch (x) { e = (x as Error).message; } LIMIT.mean = was; check('a copy that does not match the original is refused and removed', /does not match the original closely enough/.test(e) && !existsSync(at('strict.heic')) && !readdirSync(path.dirname(at('x'))).some((f) => f.startsWith('strict')), e); }

for (const [n, from] of Object.entries(pics)) {
  console.log(`--- ${n}`); const src = J(`Media/Trip/${n}${ext(from)}`), was = sha(src), full = n === 'TURNED' || n === 'DEEP' || n === 'LIGHTROOM', copyWas = sha(J(`Edit/Active Edits/${W(n)}${ext(from)}`));
  check('the export differs from the original only for LIGHTROOM', (copyWas !== was) === (n === 'LIGHTROOM'));
  r = await call('start_editing', { name: n }); check('starts, and says how it differs from a RAW file', !r.err && /Use warmth/.test(r.t), r.t); if (r.err) continue;
  // As Tedography shows the original: upright, in its own colors.
  const seen = at(`${n}-seen.png`); execFileSync('/usr/bin/sips', ['-s', 'format', 'png', '--matchTo', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', src, '--out', seen], { stdio: 'ignore' });
  const o = exif(src, 'Orientation').Orientation ?? 1, upright = await (o === 2 ? sharp(seen).flop() : sharp(seen).rotate(({ 1: 0, 3: 180, 6: 90, 8: 270 } as Record<number, number>)[o]!)).png().toBuffer();
  const p0 = (await call('preview_whole', { long_edge: 1000 })).img!, m0 = await sharp(p0).metadata() as { width: number; height: number }, mu = await sharp(upright).metadata() as { width: number; height: number };
  const d = await apart(p0, upright), turned = Math.min(await apart(p0, await sharp(upright).rotate(180).toBuffer()), await apart(p0, await sharp(upright).flop().toBuffer()));
  check('looks like the original: upright once, same colors', d < 2 && d < turned / 3 && Math.abs(m0.width / m0.height - mu.width / mu.height) < 0.01, `${d.toFixed(2)} of 255 on average; turned or mirrored ${turned.toFixed(1)}`);
  const b0 = await mean(p0), sum = (x: number[]) => x[0]! + x[1]! + x[2]!;
  r = await call('raw_set_settings', { exposure: 0.7, warmth: 25, preview_long_edge: 1000 }); const b1 = r.img ? await mean(r.img) : b0;
  check('exposure and warmth take effect', !r.err && sum(b1) > sum(b0) + 20 && b1[0] - b1[2] > b0[0] - b0[2] + 5, `mean ${b0.map((x) => x.toFixed(0)).join('/')} → ${b1.map((x) => x.toFixed(0)).join('/')}`);
  if (n === 'GREY') { check('a black-and-white picture starts neutral', Math.max(...b0) - Math.min(...b0) < 1.5, b0.map((x) => x.toFixed(1)).join('/')); }
  await call('undo');
  r = await call('raw_geometry', { crop: { left: 20, top: 10 }, preview_long_edge: 1000 }); const cut = await sharp(upright).extract({ left: Math.round(mu.width * 0.2), top: Math.round(mu.height * 0.1), width: Math.floor(mu.width * 0.8), height: Math.floor(mu.height * 0.9) }).toBuffer();
  const other = await sharp(upright).extract({ left: 0, top: 0, width: Math.floor(mu.width * 0.8), height: Math.floor(mu.height * 0.9) }).toBuffer();
  const dc = r.img ? await apart(r.img, cut) : 99, dw = r.img ? await apart(r.img, other) : 0; check('the crop removes the left and top edges, as displayed', !r.err && dc < 6 && dc < dw / 4, r.err ? r.t : `${dc.toFixed(2)}, against the right and bottom ${dw.toFixed(1)}`);
  if (!full) { await call('undo'); r = await call('request_delivery'); check('request_delivery: checks pass', !r.err && /APPROVAL CODE/.test(r.t), r.t); r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('closed', !r.err, r.err ? r.t : ''); check('original unchanged', sha(src) === was); continue; }
  r = await call('raw_set_settings', { temperature: 5000 }); check('kelvin refused', r.err && /JPEG or TIFF/.test(r.t), r.t);
  r = await call('raw_set_settings', { lens_correction: true }); check('lens correction refused', r.err && /already a finished picture/.test(r.t), r.t);
  // The session's exact copy must stay as it was.
  { const st = state(), f = st.s.exact, s = new Session(st.file); check('verify: exact copy unchanged', /Exact copy of the original[^\n]*unchanged/.test(await s.verify()) && sha(f) === was); renameSync(f, `${f}.away`); check('verify: a missing exact copy is a problem', /PROBLEM: the session's exact copy/.test(await s.verify())); renameSync(`${f}.away`, f); }
  r = await call('start_photoshop_editing'); check('into Photoshop', !r.err, r.err ? r.t : '');
  r = await call('local_adjustment', { name: 'lift', brightness: 6 }); check('a Photoshop adjustment', !r.err, r.err ? r.t : '');
  r = await call('compare_before_after', { before: 'start', long_edge: 800 }); check('before and after', !r.err && !!r.img, r.err ? r.t : '');
  r = await call('request_delivery'); const code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('request_delivery: checks pass', !r.err && !!code, r.t); if (!code) { await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); continue; }
  r = await call('deliver', { approval_code: code }); check('delivered; says Tedography imports it by itself, without replacing', !r.err && /Tedography imports the picture by itself/.test(r.t) && !/replaces/.test(r.t), r.t);
  const st = state().s, jpg = st.delivered?.files.find((f: any) => f.role === 'finished JPEG'), psd = st.delivered?.files.find((f: any) => f.role === 'master PSD'), rec = st.delivered && JSON.parse(readFileSync(st.delivered.record, 'utf-8')); if (!jpg) { check('delivery recorded', false); continue; }
  check('name: Import matches it to the photo', path.basename(jpg.path) === `${W(n)}_edited_photobridge.jpg`, path.basename(jpg.path));
  check('the record names the original and the export, not the HEIC copy', rec.original.sha === was && rec.prepared.sha === copyWas);
  const tags = ['DateTimeOriginal', 'Make', 'Model', 'ISO', 'FNumber', 'ExposureTime', 'GPSLatitude', 'GPSLongitude'], a = exif(src, ...tags), b = exif(jpg.path, ...tags, 'Orientation', 'ImageWidth', 'ImageHeight', 'ProfileDescription');
  check('JPEG: date, camera, exposure and place kept', tags.every((t) => a[t] === undefined ? b[t] === undefined : Math.abs(Number(a[t]) - Number(b[t])) < 1e-4 || a[t] === b[t]) && (!!b.DateTimeOriginal || !a.DateTimeOriginal), tags.map((t) => `${t} ${b[t]}`).join(', '));
  check('JPEG: cropped size, upright, sRGB', Math.abs(b.ImageWidth - mu.width * 0.8) <= 3 && Math.abs(b.ImageHeight - mu.height * 0.9) <= 3 && b.Orientation === 1 && /sRGB/.test(b.ProfileDescription), `${b.ImageWidth} × ${b.ImageHeight}`);
  check('master PSD is 16-bit', exif(psd.path, 'BitDepth').BitDepth === 16);
  r = await call('check_import'); check('check_import: not imported yet', /not imported yet/i.test(r.t), r.t);
  renameSync(jpg.path, J('Media/Trip', path.basename(jpg.path))); mkdirSync(J('Derived/thumbnails'), { recursive: true }); writeFileSync(J('Derived/thumbnails', `${jpg.sha}.jpg`), 'x');
  r = await call('check_import'); check('check_import: verified beside the original, self-check passed', /beside the original/.test(r.t) && /Self-check: all passed/.test(r.t), r.t);
  check('original and export unchanged, nothing added beside them', sha(src) === was && sha(J(`Edit/Active Edits/${W(n)}${ext(from)}`)) === copyWas && !readdirSync(J('Media/Trip')).some((f) => /\.(xmp|heic)$/i.test(f)));
  r = await call('start_editing', { name: n }); check('a delivered picture is not started again', r.err && /already delivered/.test(r.t), r.t);
}
// An original changed during the session stops the delivery.
{ const n = 'ADOBE', f = J(`Media/Trip/${n}.JPG`), keep = readFileSync(f); r = await call('start_editing', { name: n }); check('a closed picture can be started again', !r.err, r.err ? r.t : ''); appendFileSync(f, '!'); r = await call('request_delivery'); check('a changed original stops the approval', r.err && /PROBLEM: the original/.test(r.t), r.t); writeFileSync(f, keep); await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); }
execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName.indexOf(${JSON.stringify(BASE + '/')}) === 0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`)}`]);
await c.close(); server.closeAllConnections(); server.close();
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
