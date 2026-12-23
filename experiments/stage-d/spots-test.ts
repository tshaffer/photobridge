// Tests remove_spots through the MCP tools on disposable copies:  npx tsx spots-test.ts
// Uses its own trial folder, so the active session is not touched. Also measures Photoshop's network traffic: rerun after every Photoshop update.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/remove-tool/tests'));
mkdirSync(T, { recursive: true });
const { startService } = await import('./service.ts'), { Session } = await import('./session.ts'), { checkRemoval, REMOVE_JS, spotStroke } = await import('./remove.ts');
const PHOTO = path.join(HOME, 'PhotoBridgeTrials/remove-tool/flare.HEIC'), SLIDE = path.join(HOME, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW'), XMP = path.join(REAL, 'inputs/DSC02703.slidescan.xmp');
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
const { server, url } = await startService({ port: 8797, signin: false }); // one service process caches one session, so each picture gets its own run
const which = process.argv[2] ?? 'photo', name = `spots-${which}-${Date.now() % 1e6}`;
execFileSync('npx', ['tsx', 'setup.ts', name, '--source', which === 'photo' ? PHOTO : SLIDE, ...(which === 'photo' ? [] : ['--sidecar', XMP])], { stdio: 'inherit', env: { ...process.env, STAGE_D_DIR: T } });
writeFileSync(path.join(T, 'active.json'), JSON.stringify({ session: name }));
const c = new Client({ name: 'spots-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: (u, i) => fetch(u, { ...i, headers: { ...Object.fromEntries(new Headers(i?.headers as any)), connection: 'close' } }) }));
const call = async (n: string, a: object = {}) => { const t = Date.now(), r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 300000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, pics: r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')) as Buffer[], bytes: JSON.stringify(r).length, ms: Date.now() - t }; };
let psd = ''; const file = path.join(T, name, 'state.json');
const D = () => `var d=null; for (var i=0;i<app.documents.length;i++){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) d = app.documents[i]; } catch(e){} } app.activeDocument = d;`;
const look = () => JSON.parse(ps(`${D()} var L=[],h=[]; for (var i=0;i<d.layers.length;i++) L.push('"'+d.layers[i].name+(d.layers[i].visible?'':' HIDDEN')+'"'); for (i=0;i<d.historyStates.length;i++) h.push('"'+d.historyStates[i].name+'"'); '{"layers":['+L.join(',')+'],"hist":['+h.join(',')+'],"tool":"'+app.currentTool+'"}'`)) as { layers: string[]; hist: string[]; tool: string };
type Raw = { d: Uint16Array; W: number; H: number };
/** 16-bit, in the document's own colours; only: the index from the bottom of the one layer to show, or 'pixels' for no adjustment layers. */
async function full(only?: 'background' | 'pixels'): Promise<Raw> {
  const f = path.join(T, 'full.tif');
  ps(`${D()} var c=d.duplicate('pbtest',false); ${only ? `for (var i=c.layers.length-1;i>=0;i--) { var l=c.layers[i]; if (${only === 'background' ? 'i!==c.layers.length-1' : 'l.kind!==LayerKind.NORMAL'}) l.remove(); }` : ''} c.flatten(); while (c.channels.length>3) c.channels[3].remove(); var o=new TiffSaveOptions(); o.imageCompression=TIFFEncoding.NONE; o.layers=false; c.saveAs(new File(${JSON.stringify(f)}),o,true); c.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; 1`);
  const { data, info } = await sharp(f).toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true }); return { d: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), W: info.width, H: info.height };
}
const same = (a: Raw, b: Raw) => { let n = 0; for (let i = 0; i < a.d.length; i++) if (a.d[i] !== b.d[i]) n++; return n; };
const gap = (a: Raw, b: Raw) => { let n = 0, m = 0, t = 0; for (let i = 0; i < a.d.length; i++) { const q = Math.abs(a.d[i]! - b.d[i]!); if (q) { n++; t += q; if (q > m) m = q; } } return n ? `${n} values differ, mean ${(t / n / 257).toFixed(2)}, most ${(m / 257).toFixed(1)} of 255` : 'identical'; };
const peak = (a: Raw, b: Raw) => { let m = 0; for (let i = 0; i < a.d.length; i++) m = Math.max(m, Math.abs(a.d[i]! - b.d[i]!)); return m / 257; };
/** Mean colour (0-255) inside a circle and in the ring round it. */
const tone = (a: Raw, x: number, y: number, r: number) => { const s = [0, 0, 0, 0], q = [0, 0, 0, 0]; for (let j = Math.floor(y - 2 * r); j <= y + 2 * r; j++) for (let i = Math.floor(x - 2 * r); i <= x + 2 * r; i++) { const h = Math.hypot(i - x, j - y), t = h < r * 0.8 ? s : h > r * 1.4 && h < 2 * r ? q : null; if (!t) continue; for (let k = 0; k < 3; k++) t[k]! += a.d[(j * a.W + i) * 3 + k]! / 257; t[3]!++; } return Math.max(...[0, 1, 2].map((k) => Math.abs(s[k]! / s[3]! - q[k]! / q[3]!))); };
const before7 = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
try {
  const slide = which === 'slide';
  let r = await call('remove_spots', { spots: [{ x: 50, y: 50, w: 1, h: 1 }] }); check('refused before Photoshop editing starts', r.err, r.t);
  r = await call('start_photoshop_editing'); check('start Photoshop editing', !r.err, r.err ? r.t : ''); psd = JSON.parse(readFileSync(file, 'utf-8')).ps.path;
  ps(`${D()} app.currentTool='magicLassoTool'; 1`); const base = await full('background'), W = base.W, H = base.H;
  r = await call('local_adjustment', { name: 'Look', brightness: 30, warmth: 12, contrast: 10 }); check('a strong adjustment above', !r.err, r.err ? r.t : '');
  const adj0 = await full();
  const e = (x: number, y: number, w: number, h: number) => ({ x: (x / W) * 100, y: (y / H) * 100, w: (w / W) * 100, h: (h / H) * 100 });
  const spots = slide ? [e(W * 0.2, H * 0.15, 40, 40), e(W * 0.7, H * 0.2, 60, 45), e(W * 0.5, H * 0.75, 45, 45)] : [e(3240, 2579, 84, 176), e(3303, 4225, 72, 72), e(2278, 1439, 48, 48)];
  const a0 = look(), tr = await traffic(() => call('remove_spots', { spots })); r = tr.r; check('remove three spots', !r.err && r.pics.length === 3, `${r.ms} ms, ${Math.round(r.bytes / 1024)} KB answer; ${r.t}`);
  check('nothing uploaded', tr.sentKB < 60 && tr.samples > 20, `sent ${tr.sentKB} KB, received ${tr.gotKB} KB, ${tr.samples} samples`);
  r.pics.forEach((p, i) => writeFileSync(path.join(T, `${which}-spot${i + 1}.jpg`), p));
  const a1 = look(); check('one history step', a1.hist.length === a0.hist.length + 1 && /remove 3 spots/.test(a1.hist.at(-1)!), a1.hist.at(-1));
  check('Retouch lies below the adjustments, all visible', a1.layers.at(-2) === 'Retouch' && a1.layers.at(-3)!.startsWith('Look') && !a1.layers.some((l) => /HIDDEN/.test(l)), a1.layers.join(', ')); check('current tool restored', a1.tool === a0.tool, a1.tool);
  check('the Background is identical to the bit', same(base, await full('background')) === 0);
  const adj1 = await full(), st = spots.map((x) => spotStroke(x, W, H));
  { let far = 0; for (let i = 0; i < adj1.d.length; i += 3) if (adj1.d[i] !== adj0.d[i] || adj1.d[i + 1] !== adj0.d[i + 1] || adj1.d[i + 2] !== adj0.d[i + 2]) { const x = (i / 3) % W, y = Math.floor(i / 3 / W); let m = 1e9; for (const k of st) for (let j = 1; j < k.pts.length; j++) { const [p, q] = k.pts[j - 1]!, [u, v] = k.pts[j]!, dx = u - p, dy = v - q, t = Math.max(0, Math.min(1, ((x - p) * dx + (y - q) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - p - t * dx, y - q - t * dy) - k.brush / 2); } far = Math.max(far, m); } check('16-bit check: nothing changed more than 3 px outside', far <= 3, `${far.toFixed(1)} px`); }
  if (!slide) { const o = tone(adj0, 2278, 1439, 12), n1 = tone(adj1, 2278, 1439, 24), n2 = tone(await full('pixels'), 2278, 1439, 24); check('repair matches its surroundings, with and without the adjustment (not adjusted twice)', n1 < 4 && n2 < 4, `difference ${n1.toFixed(1)} and ${n2.toFixed(1)} of 255; with the boat ${o.toFixed(1)}`); }
  r = await call('undo'); check('undo: the picture is exactly as before', !r.err && same(adj0, await full()) === 0 && look().layers.join() === a0.layers.join(), look().layers.join(', '));
  r = await call('remove_spots', { spots }); const again = await full(); check('the same removal again gives the same picture (to rounding)', !r.err && peak(adj1, again) < 0.5, gap(adj1, again) + (r.err ? r.t : ''));
  ps(`${D()} var h=d.historyStates; d.activeHistoryState=h[h.length-2]; d.activeHistoryState=h[h.length-1]; 1`); check('stepping back and forward in History keeps every layer visible', !look().layers.some((l) => /HIDDEN/.test(l)) && same(again, await full()) === 0);
  if (process.argv[3] === 'repeat') for (let i = 0; i < 4; i++) { await call('undo'); await call('remove_spots', { spots }); const z = await full(); console.log(`   repeat ${i + 1}: against the first ${gap(adj1, z)}; against the second ${gap(again, z)}`); }
  if (!slide) {
    r = await call('remove_spots', { spots: [e(6, 6, 60, 60), e(W - 400, 300, 50, 50)] }); let L = look(); check('a spot in the corner; the same Retouch layer is used again', !r.err && L.layers.filter((l) => l === 'Retouch').length === 1, r.t);
    r = await call('local_adjustment', { name: 'Look', brightness: 10 }); check('adjustments can still be changed, above the retouching', !r.err && look().layers.indexOf('Retouch') > look().layers.indexOf('Look - curves'), look().layers.join(', '));
    r = await call('remove_spots', { spots: Array.from({ length: 10 }, (_, i) => e(400 + i * 500, 3300, 295, 295)) }); check('ten large spots in one call', !r.err, `${r.err ? r.t : ''}${r.ms} ms, ${r.pics.length} pictures, ${Math.round(r.bytes / 1024)} KB answer`); check('   the answer fits', r.bytes < 3.1 * (1 << 20)); await call('undo');
    // Refusals: the document must not change.
    const s0 = look(), still = () => JSON.stringify(look()) === JSON.stringify(s0);
    r = await call('remove_spots', { spots: [{ x: 50, y: 50, w: 12, h: 12 }, { x: 20, y: 50, w: 12, h: 12 }, { x: 80, y: 50, w: 12, h: 12 }] }); check('too large an area refused', r.err && still(), r.t);
    r = await call('remove_spots', { spots: [{ x: 50, y: 50, w: 30, h: 1 }] }); check('too large a spot refused', r.err && still(), r.t);
    ps(`${D()} d.layers[0].visible=false; 1`); r = await call('remove_spots', { spots: [spots[2]] }); check('refused while a layer is hidden', r.err && /hidden/.test(r.t), r.t); ps(`${D()} d.layers[0].visible=true; 1`);
    const own = new Session(file); let msg = ''; const bad = path.join(T, 'bad.bin'); writeFileSync(bad, 'not a stroke');
    try { await own.psEdit('remove bad data', `${REMOVE_JS} pbRemove(d, R, [{file: ${JSON.stringify(bad)}, brush: 30}]);`, 60); } catch (x) { msg = String(x); } check('a failing stroke is undone, layers visible again', /undone/.test(msg) && !look().layers.some((l) => /HIDDEN/.test(l)) && look().layers.join() === s0.layers.join() && look().tool === s0.tool, msg);
    r = await call('preview_whole'); check('   and the session carries on', !r.err, r.err ? r.t : '');
    // A selection Ted left active must not limit the removal.
    ps(`${D()} d.selection.select([[0,0],[200,0],[200,200],[0,200]]); 1`); r = await call('remove_spots', { spots: [e(4500, 900, 50, 50)] }); check('a change by hand: refused until adopted', r.err && /adopt/.test(r.t), r.t);
    await call('adopt_outside_changes'); r = await call('remove_spots', { spots: [e(4500, 900, 50, 50)] }); check('a leftover selection does not block the removal', !r.err && !/WARNING/.test(r.t), r.t);
    // A pixel layer above an adjustment hides the spot.
    ps(`${D()} d.activeLayer=d.layers[0]; var l=d.artLayers.add(); d.selection.selectAll(); d.selection.fill(app.foregroundColor); d.selection.deselect(); 1`); await call('adopt_outside_changes'); const s1 = look();
    r = await call('remove_spots', { spots: [e(4000, 900, 50, 50)] }); check('a covered spot: reported and undone', r.err && /no visible difference/.test(r.t) && look().layers.join() === s1.layers.join(), r.t);
    ps(`${D()} d.layers[0].remove(); d.layers[0].grouped=true; 1`); await call('adopt_outside_changes'); r = await call('remove_spots', { spots: [e(4000, 900, 50, 50)] }); check('a clipped layer: refused, nothing changed', r.err && /clipped/.test(r.t), r.t); ps(`${D()} d.layers[0].grouped=false; 1`); await call('adopt_outside_changes');
    // The check itself, on made-up pictures.
    const p1 = path.join(T, 'c1.png'), p2 = path.join(T, 'c2.png'), mk = (f: string, dots: number[][]) => { const b = Buffer.alloc(300 * 200 * 3, 90); for (const [x, y] of dots) b[(y! * 300 + x!) * 3] = 200; return sharp(b, { raw: { width: 300, height: 200, channels: 3 } }).png().toFile(f); };
    const k = [spotStroke({ x: 50, y: 50, w: 10, h: 15 }, 300, 200)]; await mk(p1, []); await mk(p2, [[150, 100]]); const g = await checkRemoval(p1, p2, k); await mk(p2, [[150, 100], [250, 20]]); const b = await checkRemoval(p1, p2, k); check('the check catches a change elsewhere', g.stray === 0 && g.changed[0] === 1 && b.stray === 1 && b.farthest > 100, JSON.stringify([g, b]));
  }
  r = await call('save_and_export'); check('save and export', !r.err && !/MISSING/.test(r.t), r.t); check('   Retouch saved in the 16-bit PSD', /16-bit/.test(r.t) && /Retouch/.test(r.t));
  check('no temporary stroke files left', !readdirSync(path.join(T, name, 'work')).some((f) => f.endsWith('.bin'))); check('the real active session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === before7);
} finally {
  await c.close(); server.closeAllConnections(); server.close();
  if (psd && existsSync(psd)) ps(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`);
  console.log(`${pass} passed, ${fail} failed.`);
}
process.exit(fail ? 1 : 0);
