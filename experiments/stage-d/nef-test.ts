// End-to-end test of Nikon NEF photographs through PhotoBridge's own tools and Photoshop, in a disposable tree laid out like Tedography's
// (~/PhotoBridgeTrials/nef-tests). Sources are disposable copies of Ted's NEFs in ~/PhotoBridgeTrials/nef-probe.
//   npx tsx nef-test.ts [photos, default L1 L4 L6 L7 L8 L9]   Closes only documents inside its own folder.
// L1 landscape; L4 turned 270° in Nikon Transfer; L6 turned by the camera (orientation 8); L9 turned 90° in Nikon Transfer;
// L7 (turned 270°) and L8 saved by Nikon Capture Editor, with only a small JPEG inside.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
sharp.cache(false);
const HOME = process.env.HOME!, SRC = path.join(HOME, 'PhotoBridgeTrials/nef-probe'), BASE = path.join(HOME, 'PhotoBridgeTrials/nef-tests');
process.env.PB_IMPORT_WAIT_MS ??= '0'; // no Tedography runs here: imports are imitated
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
const { sha } = await import('./session.ts'), { nefShape, nikonTags } = await import('./nef.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, ok ? 160 : 900)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['L1', 'L4', 'L6', 'L7', 'L8', 'L9'], W = (n: string) => `${n}__tdg0f1023d0`;
const jpgFile = path.join(BASE, 'fake.jpg'); await sharp({ create: { width: 200, height: 100, channels: 3, background: '#888' } }).jpeg().toFile(jpgFile);
for (const n of names) { put(J(`Media/Trip/${n}.NEF`), path.join(SRC, `${n}.NEF`)); put(J(`Media/Trash/Trip/${n}.NEF`), path.join(SRC, `${n}.NEF`)); put(J(`Edit/Active Edits/${W(n)}.NEF`), J(`Media/Trip/${n}.NEF`)); }
put(J(`Edit/Active Edits/${W('FAKE')}.NEF`), jpgFile); put(J('Media/Trip/FAKE.NEF'), jpgFile);
for (const n of names) if (existsSync(path.join(SRC, n.replace('L', 'J') + '.jpg'))) put(J(`Media/Trip/${n}.jpg`), path.join(SRC, n.replace('L', 'J') + '.jpg')); // the JPEG the library already had
mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [...names, 'FAKE'].map((n) => ({ sourceAssetId: `asset-${n}`, originalFilename: `${n}.NEF`, originalBasename: n, note: '', exportedFilename: `${W(n)}.NEF` })) }));
const originals = Object.fromEntries(names.map((n) => [n, sha(J(`Media/Trip/${n}.NEF`))]));

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 'nef-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); const img = r.content.find((x: any) => x.type === 'image')?.data; return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError, img: img ? Buffer.from(img, 'base64') : null }; };
const small = (b: Buffer | string, w = 60, h = 60) => sharp(b).removeAlpha().toColourspace('srgb').resize(w, h, { fit: 'fill' }).raw().toBuffer();
/** How different two pictures are, ignoring overall brightness and contrast. */
const diff = async (a: Buffer | string, b: Buffer | string) => { const z = (x: Buffer) => { const v = [...x], m = v.reduce((p, q) => p + q, 0) / v.length, s = Math.sqrt(v.reduce((p, q) => p + (q - m) ** 2, 0) / v.length) || 1; return v.map((q) => (q - m) / s); }; const [p, q] = [z(await small(a)), z(await small(b))]; return Math.sqrt(p.reduce((s, v, i) => s + (v - q[i]!) ** 2, 0) / p.length); };
/** The same for a JPEG that Capture NX cropped: the best match with any part of the picture that has its shape, and which part (in %). */
const diffInside = async (picture: Buffer, cropped: Buffer) => {
  const G = 24, z = (v: number[]) => { const m = v.reduce((p, q) => p + q, 0) / v.length, s = Math.sqrt(v.reduce((p, q) => p + (q - m) ** 2, 0) / v.length) || 1; return v.map((q) => (q - m) / s); };
  const grey = async (b: Buffer, o: { width: number; height: number; fit: 'fill' | 'inside' }) => { const { data, info } = await sharp(b).removeAlpha().greyscale().resize(o).raw().toBuffer({ resolveWithObject: true }); return { w: info.width, h: info.height, v: Array.from({ length: info.width * info.height }, (_, i) => data[i * info.channels]!) }; };
  const m = await sharp(cropped).metadata(), shape = m.width! / m.height!, t = z((await grey(cropped, { width: G, height: G, fit: 'fill' })).v), P = await grey(picture, { width: 240, height: 240, fit: 'inside' });
  let best = { d: 9, part: '' };
  for (let w = P.w; w >= P.w * 0.4; w -= 3) { const h = Math.round(w / shape); if (h > P.h) continue;
    for (let y = 0; y <= P.h - h; y += 3) for (let x = 0; x <= P.w - w; x += 3) { const v: number[] = []; for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) v.push(P.v[Math.floor(y + (a + 0.5) * h / G) * P.w + Math.floor(x + (b + 0.5) * w / G)]!);
      const q = z(v), d = Math.sqrt(q.reduce((s, k, i) => s + (k - t[i]!) ** 2, 0) / q.length); if (d < best.d) best = { d, part: `${Math.round(100 * w / P.w)} × ${Math.round(100 * h / P.h)}% from ${Math.round(100 * x / P.w)}, ${Math.round(100 * y / P.h)}` }; } }
  return best;
};
const mean = async (b: Buffer) => (await sharp(b).stats()).channels.slice(0, 3).map((x) => x.mean) as [number, number, number];

// Finding the library's JPEG: the same name, another name with the same number and time, and none.
{ const { findReference } = await import('./reference.ts'), d = J('ref'), nef = path.join(d, '_DSC1302.NEF'), jpg = path.join(SRC, 'J1.jpg'), as = (n: string, f = jpg) => put(path.join(d, n), f);
  put(nef, path.join(SRC, 'L1.NEF')); check('no JPEG beside the NEF: none', findReference(nef) === null);
  as('_DSC1302_NX.jpg'); as('_DSC11302.jpg'); check('another name with the same number and time: found', findReference(nef) === path.join(d, '_DSC1302_NX.jpg'));
  as('_DSC1302 other day.jpg', path.join(SRC, 'J2.jpg')); check('the same number from another day is not taken', findReference(nef) === path.join(d, '_DSC1302_NX.jpg'));
  as('_DSC1302.jpg'); check('the same name comes first', findReference(nef) === path.join(d, '_DSC1302.jpg')); }

let r = await call('list_waiting');
check('list_waiting: the NEFs can be started', names.every((n) => new RegExp(`${n} \\(photo`).test(r.t)), r.t);
r = await call('start_editing', { name: 'FAKE' }); check('a JPEG named .NEF is refused, by its content', r.err && /is a JPEG with a \.NEF name/.test(r.t), r.t);
for (const n of names) {
  console.log(`--- ${n}`);
  const src = J(`Media/Trip/${n}.NEF`), shape = await nefShape(src), tags = nikonTags(src);
  r = await call('start_editing', { name: n }); check('starts', !r.err, r.t); if (r.err) continue;
  const jpeg = existsSync(J(`Media/Trip/${n}.jpg`)); check(jpeg ? 'the library JPEG is shown at the start' : 'no library JPEG: none shown', jpeg ? !!r.img && /THE JPEG TED HAS NOW/.test(r.t) : !r.img && !/JPEG TED HAS/.test(r.t), r.t.slice(-200));
  // 1. Upright, against the camera's own JPEG inside the file, turned as the file says.
  const deg = shape.hiddenTurns * 90 || ({ 1: 0, 3: 180, 6: 90, 8: 270 } as Record<number, number>)[shape.orientation0]!;
  const inside = execFileSync('/usr/local/bin/exiftool', ['-b', '-JpgFromRaw', src], { encoding: 'buffer', maxBuffer: 1 << 26 });
  const im = await sharp(inside).metadata(), turn = shape.hiddenTurns && im.height! > im.width! ? 0 : deg; // Nikon Transfer turned some of the JPEGs inside too
  const p0 = (await call('preview_whole', { long_edge: 1000 })).img!, { width: W0, height: H0 } = await sharp(p0).metadata() as { width: number; height: number };
  const reshaped = Math.abs(Math.max(im.width!, im.height!) / Math.min(im.width!, im.height!) - 3008 / 2000) > 0.03 && im.width! > 1000; // Capture NX's cropped version (N1 to N3): it matches a part of the picture
  const score: number[] = []; let part = ''; for (const x of [0, 90, 180, 270]) { const o = await sharp(inside).rotate(turn + x).toBuffer(); if (!reshaped) { score.push(await diff(p0, o)); continue; } const y = await diffInside(p0, o); score.push(y.d); if (!x) part = ` inside ${y.part}`; }
  if (reshaped) await sharp(p0).toFile(path.join(BASE, `${n}-render.jpg`));
  check('upright, not turned twice', score[0] === Math.min(...score) && score[0]! < 0.5, score.map((x) => x.toFixed(2)).join(' ') + part);
  check('portrait or landscape as expected', (deg % 180 === 90) === (H0 > W0), `${W0} × ${H0}`);
  // 2. Settings.
  const b0 = await mean(p0);
  r = await call('raw_set_settings', { warmth: 20 }); check('warmth refused (RAW file)', r.err && /kelvin/.test(r.t), r.t);
  r = await call('raw_set_settings', { temperature: 7500, exposure: 0.3, preview_long_edge: 1000 }); const b1 = r.img ? await mean(r.img) : b0;
  r = await call('raw_set_settings', { temperature: 3800, preview_long_edge: 1000 }); const b2 = r.img ? await mean(r.img) : b0;
  check('kelvin white balance: 7500 K warmer than 3800 K', b1[0] - b1[2] > b2[0] - b2[2] + 10, `${(b1[0] - b1[2]).toFixed(0)} against ${(b2[0] - b2[2]).toFixed(0)}`);
  await call('undo'); await call('undo');
  r = await call('raw_set_settings', { lens_correction: true });
  check(n === 'L4' ? 'lens correction: no profile for this lens, said so and taken back' : 'lens correction applied with a named profile', n === 'L4' ? r.err && /no profile for this lens/.test(r.t) : !r.err && /Lens profile: Adobe \(/.test(r.t), r.t);
  if (!r.err) await call('undo');
  // 3. Crop and straighten, as displayed.
  for (const e of ['left', 'top', 'right', 'bottom'] as const) {
    r = await call('raw_geometry', { crop: { [e]: 20 }, preview_long_edge: 1000 }); if (r.err || !r.img) { check(`crop ${e}`, false, r.t); continue; }
    const cut = (x: string) => { const w = x === 'left' || x === 'right' ? Math.round(W0 * 0.8) : W0, h = x === 'top' || x === 'bottom' ? Math.round(H0 * 0.8) : H0; return sharp(p0).extract({ left: x === 'left' ? W0 - w : 0, top: x === 'top' ? H0 - h : 0, width: w, height: h }).toBuffer(); };
    const s = [] as Array<[string, number]>; for (const x of ['left', 'top', 'right', 'bottom']) s.push([x, await diff(r.img, await cut(x))]);
    const best = s.reduce((a, b) => b[1] < a[1] ? b : a); check(`crop ${e} removes the ${e} edge`, best[0] === e && best[1] < 0.2, s.map(([x, v]) => `${x} ${v.toFixed(2)}`).join(', '));
    await call('undo');
  }
  r = await call('raw_geometry', { straighten_degrees: 4, preview_long_edge: 1000 });
  if (r.img) { const mid = async (b: Buffer, d: number) => { const big = await sharp(b).resize(W0, H0, { fit: 'fill' }).rotate(d).toBuffer(), m = await sharp(big).metadata(), w = Math.round(W0 * 0.5), h = Math.round(H0 * 0.5); return sharp(big).extract({ left: Math.round((m.width! - w) / 2), top: Math.round((m.height! - h) / 2), width: w, height: h }).toBuffer(); };
    const zoom = Number(r.t.match(/reduced to ([\d.]+)%/)?.[1] ?? 100) / 100, wide = async (d: number) => { const big = await sharp(p0).rotate(d).toBuffer(), m = await sharp(big).metadata(), w = Math.round(W0 * 0.5 * zoom), h = Math.round(H0 * 0.5 * zoom); return sharp(big).extract({ left: Math.round((m.width! - w) / 2), top: Math.round((m.height! - h) / 2), width: w, height: h }).toBuffer(); };
    const q = await mid(r.img, 0), a = await diff(q, await wide(4)), b = await diff(q, await wide(-4)); check('straighten +4 turns clockwise', a < b * 0.8, `${a.toFixed(2)} against ${b.toFixed(2)}`); } else check('straighten', false, r.t);
  await call('undo');
  // 4. Photoshop, delivery, metadata.
  if (jpeg) {
    r = await call('raw_set_settings', { exposure: -1 }); check('a darker edit is flagged', /CLEARLY DARKER/.test(r.t), r.t.match(/[^|]*library JPEG[^|]*/)?.[0] ?? r.t);
    r = await call('raw_set_settings', { exposure: 1.2 }); check('a brighter edit is measured, not flagged', /Against the library JPEG, over/.test(r.t) && !/DARKER/.test(r.t), r.t.match(/[^|]*library JPEG[^|]*/)?.[0] ?? r.t);
    await call('undo'); await call('undo');
  } else { r = await call('preview_whole'); check('nothing measured without a JPEG', !/library JPEG/.test(r.t), r.t); }
  await call('raw_set_settings', { temperature: 5400, highlights: -20, shadows: 15 });
  r = await call('start_photoshop_editing'); check('into Photoshop', !r.err, r.err ? r.t : '');
  r = await call('local_adjustment', { name: 'lift', brightness: 6 }); check('a Photoshop adjustment', !r.err, r.err ? r.t : '');
  r = await call('request_delivery'); const code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('request_delivery: checks pass', !r.err && !!code, r.t); if (jpeg) check('request_delivery says how it compares with the library JPEG', /library JPEG/.test(r.t), r.t.match(/[^|]*library JPEG[^|]*/)?.[0] ?? '');
  if (!code) continue;
  r = await call('deliver', { approval_code: code }); check('delivered; says Import replaces the display', !r.err && /replaces the photo's display/.test(r.t), r.t);
  const active = JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session, st = JSON.parse(readFileSync(path.join(T, active, 'state.json'), 'utf-8'));
  const jpg = st.delivered?.files.find((f: any) => f.role === 'finished JPEG'), psd = st.delivered?.files.find((f: any) => f.role === 'master PSD');
  if (!jpg) { check('delivery recorded', false); continue; }
  const m = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-G1', '-DateTimeOriginal', '-Make', '-Model', '-ExifIFD:ISO', '-LensModel', '-Orientation', '-ImageWidth', '-ImageHeight', '-ProfileDescription', jpg.path], { encoding: 'utf-8' }))[0], o = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-DateTimeOriginal', '-Model', src], { encoding: 'utf-8' }))[0], g = (k: string) => m[Object.keys(m).find((x) => x.endsWith(`:${k}`)) ?? ''];
  check('JPEG: capture date and camera kept', g('DateTimeOriginal') === o.DateTimeOriginal && g('Model') === o.Model, `${g('DateTimeOriginal')} ${g('Model')}`);
  check('JPEG: ISO and lens moved into the standard fields', g('ISO') === tags.iso && (g('LensModel') ?? null) === tags.lens, `${g('ISO')} ${g('LensModel')}`);
  check('JPEG: full size, upright, sRGB', [g('ImageWidth'), g('ImageHeight')].sort().join() === '2000,3008' && (g('ImageHeight') > g('ImageWidth')) === (deg % 180 === 90) && g('Orientation') === 1 && /sRGB/.test(g('ProfileDescription')), `${g('ImageWidth')} × ${g('ImageHeight')} ${g('Orientation')} ${g('ProfileDescription')}`);
  const pd = execFileSync('/usr/local/bin/exiftool', ['-n', '-s3', '-BitDepth', '-ImageWidth', '-ImageHeight', psd.path], { encoding: 'utf-8' }).trim().split('\n').join(' '); check('master PSD is 16-bit', /^16 /.test(pd), pd);
  // 5. Import, as Tedography does it for a NEF.
  r = await call('check_import'); check('check_import: not imported yet', /not imported yet/i.test(r.t), r.t);
  const disp = J('Media/Trip/.tedography-display', `${n}__${jpg.sha.slice(0, 12)}.jpg`); mkdirSync(path.dirname(disp), { recursive: true }); renameSync(jpg.path, disp);
  r = await call('check_import'); check('check_import: verified after the replacement, self-check passed', /verified/i.test(r.t) && /Self-check: all passed/.test(r.t), r.t);
  check('original and prepared NEF unchanged, no sidecar beside them', sha(src) === originals[n] && sha(J(`Edit/Active Edits/${W(n)}.NEF`)) === originals[n] && !existsSync(J(`Media/Trip/${n}.xmp`)));
}
execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName.indexOf(${JSON.stringify(BASE + '/')}) === 0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`)}`]);
await c.close(); server.closeAllConnections(); server.close();
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
