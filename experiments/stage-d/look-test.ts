// ChatGPT's six regression tests (2026-12-20): PhotoBridge preserves the starting rendering unless it deliberately makes a change.
// Through Session, on disposable copies in a separate folder; compared at full size, 16-bit, in the document's own colours.   npx tsx look-test.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/look-tests')); mkdirSync(T, { recursive: true });
const { Session } = await import('./session.ts'); sharp.cache(false);
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 400)})` : ''}`); };
const ps = (js: string) => execFileSync('osascript', ['-e', 'on run argv', '-e', 'with timeout of 120 seconds', '-e', 'tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript (item 1 of argv)', '-e', 'end timeout', '-e', 'end run', js], { encoding: 'utf-8', maxBuffer: 1 << 26 }).trim();
type Img = { d: Uint16Array; W: number; H: number; set: Record<string, string> };
const render = async (s: InstanceType<typeof Session>, fresh = false): Promise<Img> => {
  if (fresh) { if (s.s.render) { ps(`for (var i=app.documents.length-1;i>=0;i--) if (app.documents[i].id===${s.s.render.docId}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); 1`); s.s.render = null; s.save(); } }
  const { docId } = await s.ensureRender(), f = path.join(T, 'r.tif');
  const x = ps(`var d; for (var i=0;i<app.documents.length;i++) if (app.documents[i].id===${docId}) d=app.documents[i]; app.activeDocument=d; var c=d.duplicate('t',true); var o=new TiffSaveOptions(); o.imageCompression=TIFFEncoding.NONE; o.layers=false; c.saveAs(new File(${JSON.stringify(f)}),o,true); c.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; d.xmpMetadata.rawData`);
  const { data, info } = await sharp(f).toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const top = x.replace(/<crs:Look[\s\S]*?<\/crs:Look>/, (m) => `<crs:LookName>${m.match(/<crs:Name>([^<]*)/)?.[1]}</crs:LookName>`); const set: Record<string, string> = {}; for (const m of top.matchAll(/<crs:(\w+)>([^<]*)<\/crs:\1>/g)) set[m[1]!] = m[2]!;
  return { d: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), W: info.width, H: info.height, set };
};
/** Compares b with the part of a that starts at (ox, oy). In 8-bit levels. */
const cmp = (a: Img, b: Img, ox = 0, oy = 0) => { const W = Math.min(b.W, a.W - ox), H = Math.min(b.H, a.H - oy); let n = 0, t = 0, m = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W * 3; x++) { const q = Math.abs(a.d[((y + oy) * a.W + ox) * 3 + x]! - b.d[y * b.W * 3 + x]!); if (q) n++; t += q; if (q > m) m = q; } return { mean: t / (W * H * 3) / 257, max: m / 257, share: n / (W * H * 3) }; };
/** Tone and colour apart from position: averages of 32 x 32 blocks, after fitting the tiny shift that resampling a tilted crop can cause (least squares on the block gradients). */
const fit = (a: Img, b: Img) => { const n = 32, R: number[][] = []; const at = (p: Img, x: number, y: number, k: number) => p.d[(y * p.W + x) * 3 + k]! / 257;
  for (let y = 0; y + n < Math.min(a.H, b.H); y += n) for (let x = 0; x + n < Math.min(a.W, b.W); x += n) for (let k = 0; k < 3; k++) { let d = 0, gx = 0, gy = 0; for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) d += at(b, x + i, y + j, k) - at(a, x + i, y + j, k); gx += at(a, x + n, y + j, k) - at(a, x, y + j, k); gy += at(a, x + j, y + n, k) - at(a, x + j, y, k); } R.push([d / (n * n), gx / (n * n), gy / (n * n)]); }
  let xx = 0, yy = 0, xy = 0, dx = 0, dy = 0, sum = 0; for (const [d, gx, gy] of R as Array<[number, number, number]>) { xx += gx * gx; yy += gy * gy; xy += gx * gy; dx += d * gx; dy += d * gy; sum += d; }
  const det = xx * yy - xy * xy, sx = (dx * yy - dy * xy) / det, sy = (dy * xx - dx * xy) / det; return { sx, sy, left: Math.max(...R.map(([d, gx, gy]) => Math.abs(d! - sx * gx! - sy * gy!))), overall: sum / R.length }; };
const say = (c: ReturnType<typeof cmp>) => c.share ? `mean ${c.mean.toFixed(4)}, most ${c.max.toFixed(2)} of 255, ${(100 * c.share).toFixed(2)}% of values differ` : 'identical to the bit';
const changed = (a: Img, b: Img) => [...new Set([...Object.keys(a.set), ...Object.keys(b.set)])].filter((k) => a.set[k] !== b.set[k] && !/^(Crop|HasCrop|HasSettings|AlreadyApplied|RawFileName)/.test(k)).map((k) => `${k} ${a.set[k] ?? '-'} → ${b.set[k] ?? '-'}`);
const make = (name: string, src: string, xmp?: string) => { const n = `${name}-${Date.now() % 1e7}`; execFileSync('npx', ['tsx', 'setup.ts', n, '--source', src, ...(xmp ? ['--sidecar', xmp] : [])], { stdio: 'ignore', env: { ...process.env, STAGE_D_DIR: T } }); return new Session(path.join(T, n, 'state.json')); };
const ARW = path.join(HOME, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW'), XMP = path.join(REAL, 'inputs/DSC02703.slidescan.xmp'), HEIC = path.join(HOME, 'PhotoBridgeTrials/remove-tool/flare.HEIC');
const real = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
for (const [kind, src, xmp, tone, key] of [['slide', ARW, XMP, { exposure: 0.4 }, 'Exposure2012'], ['HEIC', HEIC, undefined, { shadows: 20 }, 'Shadows2012']] as const) {
  console.log(`== ${kind}`); const s = make(kind.toLowerCase(), src, xmp);
  const a = await render(s), b = await render(s, true); let c = cmp(a, b); check('no adjustments, rendered twice', c.max < 0.5 && a.W === b.W && !changed(a, b).length, say(c));
  // crop: right and bottom edges as displayed, so the kept part starts at the same top left corner
  s.setGeometry({ insets: { right: 15, bottom: 10 } }); const k = await render(s);
  const same = cmp(a, k), tn = fit(a, k), w0 = changed(a, k);
  if (kind === 'slide') check('crop only: tone and colour of the kept area unchanged', tn.left < 1 && Math.abs(tn.overall) < 0.05 && !w0.length, `${k.W} × ${k.H} of ${a.W} × ${a.H}; single pixels: ${say(same)}; shifted by ${tn.sx.toFixed(2)}, ${tn.sy.toFixed(2)} px; apart from that 32 px blocks differ by at most ${tn.left.toFixed(2)}, the whole by ${tn.overall.toFixed(3)} of 255`);
  else check('crop only: the kept pixels are unchanged', same.max < 0.5 && k.W < a.W && !w0.length, `${k.W} × ${k.H} of ${a.W} × ${a.H}; ${say(same)}`);
  s.rawUndo(); s.setSliders(tone as any); const t = await render(s), w = changed(a, t); check('one tonal adjustment: only that setting changes, and it shows', w.length === 1 && w[0]!.startsWith(key) && cmp(a, t).mean > 1, `${w.join(', ')}; ${say(cmp(a, t))}`);
  s.resetAdjustments(); const r = await render(s); c = cmp(a, r); check('reset: back to the starting appearance', c.max < 0.5 && !changed(a, r).length, say(c));
  ps(`for (var i=app.documents.length-1;i>=0;i--) if (app.documents[i].id===${s.s.render!.docId}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); 1`);
}
console.log('== existing settings in a slide\'s sidecar');
{ const kept = (x: string) => ['tiff:Orientation="8"', 'CropAngle="-5.092136"', 'CropTop="0.158748"', 'CropLeft="0.089231"'].every((z) => x.includes(z));
  const p = make('plain', ARW, XMP); const a = await render(p); p.setSliders({ contrast: 10 }); const b = await render(p); check('SlideScan\'s orientation and crop kept exactly', kept(p.xml) && a.W === b.W && a.H === b.H && changed(a, b).length === 1, changed(a, b).join(', '));
  // Ted changes the settings in Camera Raw: his look and settings must survive PhotoBridge's next change.
  const q = make('ted', ARW, XMP); writeFileSync(q.s.xmp, readFileSync(XMP, 'utf-8').replace('crs:CropConstrainToWarp="0"', 'crs:CropConstrainToWarp="0"\n   crs:ProcessVersion="15.4"\n   crs:CameraProfile="Adobe Standard"\n   crs:Exposure2012="+0.35"\n   crs:Sharpness="25"'));
  const n = q.checkSidecar(), c1 = await render(q); q.setSliders({ contrast: 10 }); const d1 = await render(q); check('settings Ted made in Camera Raw are kept, and no look is added', n.length === 1 && !/crs:Look/.test(q.xml) && d1.set.Exposure2012 === '+0.35' && d1.set.Sharpness === '25' && kept(q.xml) && changed(c1, d1).length === 1, changed(c1, d1).join(', '));
  let refused = ''; try { execFileSync('npx', ['tsx', 'setup.ts', 'jpeg', '--source', path.join(REAL, 'img4436-d7/out/IMG_4436-PhotoBridge.jpg')], { stdio: 'pipe', env: { ...process.env, STAGE_D_DIR: T } }); } catch (e: any) { refused = String(e.stderr); } check('a JPEG is refused at setup', /not supported/.test(refused), refused.trim());
  // A sidecar Camera Raw ignores must be noticed: the state claims a setting that the file on disk doesn't have.
  const z = make('ignored', ARW, XMP); z.setSliders({ exposure: 1 }); writeFileSync(z.s.xmp, readFileSync(XMP, 'utf-8')); let msg = ''; try { await z.ensureRender(); } catch (e) { msg = String(e); } check('settings that did not take effect are reported', /did not apply/.test(msg), msg);
  ps(`for (var i=app.documents.length-1;i>=0;i--) { var f=''; try { f=app.documents[i].fullName.fsName; } catch(e){} if (f.indexOf('/look-tests/')>=0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } 1`); }
check('the real active session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === real);
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
