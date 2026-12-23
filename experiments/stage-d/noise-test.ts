// Tests reduce_noise through the MCP tools on a disposable copy of DSC03179 (grainy sky):  npx tsx noise-test.ts [full|dm]
// dm also runs DustMagic's automatic cleaning once, after the noise layer is removed.
// Works on a crop of the picture (same grain, a quarter of the pixels) to be quick; "full" uses the whole picture.
// Uses its own trial folder, so the active session is not touched. Also measures Photoshop's network traffic: rerun after every Photoshop update.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/noise-tests/trials'));
mkdirSync(T, { recursive: true });
const { startService } = await import('./service.ts'), { Session } = await import('./session.ts');
const SLIDE = '/Volumes/ShMedia/Tedography/Slides/Scans/T005/DSC03179.ARW', XMP = path.join(HOME, 'PhotoBridgeTrials/noise-tests/DSC03179.slidescan.xmp');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 260)})` : ''}`); };
const ps = (js: string) => execFileSync('osascript', ['-e', 'on run argv', '-e', 'tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript (item 1 of argv)', '-e', 'end run', js], { encoding: 'utf-8' }).trim();

// Photoshop's traffic, added up per connection.
const pid = execFileSync('pgrep', ['-f', 'Adobe Photoshop 2027.app/Contents/MacOS/Adobe Photoshop 2027'], { encoding: 'utf-8' }).split('\n')[0]!;
const net = () => new Promise<Map<string, [number, number]>>((res) => execFile('nettop', ['-x', '-n', '-L', '1', '-p', pid, '-J', 'bytes_in,bytes_out'], (_e, out) => res(new Map(out.split('\n').map((l) => l.split(',')).filter((f) => f[0]!.includes('<->')).map((f) => [f[0]!, [Number(f[1]) || 0, Number(f[2]) || 0]])))));
async function traffic<R>(fn: () => Promise<R>): Promise<{ r: R; sentKB: number; gotKB: number; samples: number }> {
  const first = await net(), last = new Map(first); let on = true, samples = 1;
  const loop = (async () => { while (on) { for (const [k, v] of await net()) last.set(k, v); samples++; await new Promise((z) => setTimeout(z, 120)); } })();
  const r = await fn(); await new Promise((z) => setTimeout(z, 2500)); on = false; await loop;
  let i = 0, o = 0; for (const [k, v] of last) { const f = first.get(k) ?? [0, 0]; i += Math.max(0, v[0] - f[0]); o += Math.max(0, v[1] - f[1]); }
  return { r, sentKB: Math.round(o / 1024), gotKB: Math.round(i / 1024), samples };
}
const { server, url } = await startService({ port: 8798, signin: false }); // one service process caches one session, so each picture gets its own run
const name = `noise-${Date.now() % 1e6}`;
execFileSync('npx', ['tsx', 'setup.ts', name, '--source', SLIDE, '--sidecar', XMP], { stdio: 'inherit', env: { ...process.env, STAGE_D_DIR: T } });
writeFileSync(path.join(T, 'active.json'), JSON.stringify({ session: name }));
const c = new Client({ name: 'noise-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: (u, i) => fetch(u, { ...i, headers: { ...Object.fromEntries(new Headers(i?.headers as any)), connection: 'close' } }) }));
const call = async (n: string, a: object = {}) => { const t = Date.now(), r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 300000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, pics: r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')) as Buffer[], bytes: JSON.stringify(r).length, ms: Date.now() - t }; };
let psd = ''; const file = path.join(T, name, 'state.json');
const D = () => `var d=null; for (var i=0;i<app.documents.length;i++){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) d = app.documents[i]; } catch(e){} } app.activeDocument = d;`;
const look = () => JSON.parse(ps(`${D()} var L=[],h=[]; for (var i=0;i<d.layers.length;i++) L.push('"'+d.layers[i].name+(d.layers[i].visible?'':' HIDDEN')+'"'); for (i=0;i<d.historyStates.length;i++) h.push('"'+d.historyStates[i].name+'"'); '{"layers":['+L.join(',')+'],"hist":['+h.join(',')+'],"tool":"'+app.currentTool+'"}'`)) as { layers: string[]; hist: string[]; tool: string };
const SX = process.argv[2] === 'full' ? 1800 : 600;
type Raw = { d: Uint16Array; W: number; H: number };
/** 16-bit, in the document's own colours; only: the index from the bottom of the one layer to show, or 'pixels' for no adjustment layers. */
async function full(only?: 'background' | 'pixels' | 'sky'): Promise<Raw> {
  const f = path.join(T, 'full.tif');
  ps(`${D()} var c=d.duplicate('pbtest',false); ${only === 'sky' ? `c.crop([${SX},0,${SX + 1000},600]);` : only ? `for (var i=c.layers.length-1;i>=0;i--) { var l=c.layers[i]; if (${only === 'background' ? 'i!==c.layers.length-1' : 'l.kind!==LayerKind.NORMAL'}) l.remove(); }` : ''} c.flatten(); while (c.channels.length>3) c.channels[3].remove(); var o=new TiffSaveOptions(); o.imageCompression=TIFFEncoding.NONE; o.layers=false; c.saveAs(new File(${JSON.stringify(f)}),o,true); c.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; 1`);
  const { data, info } = await sharp(f).toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true }); return { d: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), W: info.width, H: info.height };
}
const same = (a: Raw, b: Raw) => { let n = 0; for (let i = 0; i < a.d.length; i++) if (a.d[i] !== b.d[i]) n++; return n; };
const gap = (a: Raw, b: Raw) => { let n = 0, m = 0, t = 0; for (let i = 0; i < a.d.length; i++) { const q = Math.abs(a.d[i]! - b.d[i]!); if (q) { n++; t += q; if (q > m) m = q; } } return n ? `${n} values differ, mean ${(t / n / 257).toFixed(2)}, most ${(m / 257).toFixed(1)} of 255` : 'identical'; };
const peak = (a: Raw, b: Raw) => { let m = 0; for (let i = 0; i < a.d.length; i++) m = Math.max(m, Math.abs(a.d[i]! - b.d[i]!)); return m / 257; };
const before7 = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
/** Fine grain (0-255) in a box given in pixels. */
const grain = (a: Raw, x0: number, y0: number, w: number, h: number) => { let t = 0, n = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) for (let k = 0; k < 3; k++) { const p = (y * a.W + x) * 3 + k, q = (a.d[p]! - a.d[p + (a.W + 1) * 3]!) / 257; t += q * q; n++; } return Math.sqrt(t / n / 2); };
try {
  const big = process.argv[2] === 'full', R = big ? { x: 38, y: 1, w: 16, h: 18 } : { x: 20, y: 2, w: 32, h: 45 };
  let r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 60, region: R }); check('refused in the RAW phase', r.err, r.t);
  r = await call('raw_set_settings', { exposure: 0.15, contrast: -12, highlights: -62, shadows: 70, whites: -16, blacks: 20, temperature: 4000, tint: 13, saturation: -8 }); check('the tone used for the real picture', !r.err, r.err ? r.t : '');
  if (!big) { r = await call('raw_geometry', { crop: { left: 25, right: 25, bottom: 40 } }); check('cropped for speed', !r.err, r.err ? r.t : ''); }
  r = await call('start_photoshop_editing'); check('start Photoshop editing', !r.err, r.err ? r.t : ''); psd = JSON.parse(readFileSync(file, 'utf-8')).ps.path;
  r = await call('local_adjustment', { name: 'Look', brightness: 10, warmth: 5 }); check('an adjustment above', !r.err, r.err ? r.t : '');
  const l0 = look(); r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 60, region: R }); check('no such mask: refused, nothing changed', r.err && look().layers.join() === l0.layers.join(), r.t);
  r = await call('select_area', { name: 'Sky', area: 'sky' }); check('sky mask', !r.err, r.t);
  const a0 = await full(), s0 = await full('sky'), h0 = look();
  const tr = await traffic(() => call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 60, color: 40, region: R })); r = tr.r;
  check('reduce noise in the sky', !r.err && r.pics.length === 1, `${r.ms} ms, ${Math.round(r.bytes / 1024)} KB; ${r.t}`); if (r.pics[0]) writeFileSync(path.join(T, 'pair.jpg'), r.pics[0]);
  check('nothing uploaded', tr.sentKB < 60 && tr.samples > 10, `sent ${tr.sentKB} KB, received ${tr.gotKB} KB, ${tr.samples} samples`);
  const h1 = look(), a1 = await full(); check('one history step', h1.hist.length === h0.hist.length + 1 && /reduce noise Sky/.test(h1.hist.at(-1)!), h1.hist.at(-1));
  check('layer below the adjustments, all visible', h1.layers.at(-2) === 'Sky (noise reduction)' && h1.layers.length === h0.layers.length + 1 && h1.layers.at(-3)!.startsWith('Look') && !h1.layers.some((l) => /HIDDEN/.test(l)), h1.layers.join(', '));
  const X = SX + 240, Y = 95, g0 = grain(a0, X, Y, 200, 200), g1 = grain(a1, X, Y, 200, 200); check('grain in the sky at least halved', g1 < g0 / 2, `${g0.toFixed(2)} to ${g1.toFixed(2)}`);
  const s1 = await full('sky');
  const low = (a: Raw) => a.d.subarray(Math.round(a.H * 0.6) * a.W * 3); check('the lower 40% of the picture is untouched', low(a0).every((v, i) => v === low(a1)[i]));
  r = await call('local_adjustment', { name: 'Sky', brightness: 5 }); check('an adjustment with the same name keeps the noise layer', !r.err && look().layers.includes('Sky (noise reduction)'), look().layers.join(', ')); await call('undo');
  r = await call('dustmagic_start'); check('DustMagic refused while a noise layer would hide its result', r.err && /Remove it first/.test(r.t), r.t);
  r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 30, color: 20, region: R }); const h2 = look(), a2 = await full('sky'), g2 = grain(a2, X - SX, Y, 200, 200); check('same name replaces it, from the original pixels', !r.err && /replaced/.test(r.t) && h2.layers.length === h1.layers.length && g2 > g1 && g2 < g0, `grain ${g2.toFixed(2)}`);
  r = await call('undo'); check('undo restores the earlier amount', !r.err && same(await full('sky'), s1) === 0, r.t);
  r = await call('remove_spots', { spots: [big ? { x: 45, y: 6, w: 1, h: 1.4 } : { x: 40, y: 12, w: 2, h: 2.8 }] }); check('spot removal still works on top', !r.err || /no visible difference/.test(r.t), r.t); if (!r.err) await call('undo');
  r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 0, color: 0, region: R }); check('both amounts 0 remove it: back to the start exactly', !r.err && same(await full('sky'), s0) === 0 && look().layers.join() === h0.layers.join(), r.t);
  r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 0, color: 0, region: R }); check('nothing to remove: refused', r.err, r.t);
  if (process.argv[2] === 'dm') { r = await call('dustmagic_start', { mode: 'auto' }); check('DustMagic starts once the noise layer is gone', !r.err, r.t); r = await call('dustmagic_finish', { wait_seconds: 50 }); check('and its cleaned layer comes back', !r.err && look().layers.includes('DustMagic Cleaned'), r.t);
    r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 60, color: 40, region: R }); check('noise reduced again, above the cleaned layer', !r.err && look().layers.slice(-3).join() === 'Sky (noise reduction),DustMagic Cleaned,Background', look().layers.join(', ')); }
  ps(`${D()} d.selection.select([[0,0],[200,0],[200,200],[0,200]]); 1`); r = await call('reduce_noise', { name: 'Sky', mask: 'Sky', luminance: 40, region: R }); check('a change by hand: refused until adopted', r.err && /adopt|outside/.test(r.t), r.t);
} finally {
  try { ps(`${D()} if (d) d.close(SaveOptions.DONOTSAVECHANGES); 1`); } catch (e) { console.log('close:', String(e).slice(0, 200)); }
  check('the real active session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === before7);
  await c.close(); server.close();
}
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
