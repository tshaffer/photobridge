// Tests the advanced masks on a disposable copy of a photo, through the MCP tools, then checks them independently:
// the mask channels are exported from Photoshop by a separate script and compared pixel by pixel with what they should be.
//   npx tsx mask-test.ts <photo.heic> '<json: {"people":[{"name":"P1","box":{"x":..,"y":..,"w":..,"h":..}},…],"sky":true|false}>'
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { strength, type Gradient } from './gradient.ts';
import { startService } from './service.ts';
import { TRIALS } from './store.ts';
sharp.cache(false);
const photo = path.resolve(process.argv[2]!), spec = JSON.parse(process.argv[3]!) as { people: Array<{ name: string; box: any }>; sky: boolean };
if (/IMG_4122/i.test(photo)) { console.error('IMG_4122 is kept for session 4.'); process.exit(1); }
const live = JSON.parse(readFileSync(path.join(TRIALS, 'active.json'), 'utf-8')).session;
const name = `probe-mask-${path.parse(photo).name.replace(/\W/g, '')}-${Date.now() % 100000}`, dir = path.join(TRIALS, name);
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex'), before = sha(readFileSync(photo));
const ps = (js: string) => execFileSync('osascript', ['-e', `on run argv\nwith timeout of 120 seconds\ntell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript (item 1 of argv)\nend timeout\nend run`, js], { encoding: 'utf-8' }).trim();
let pass = 0, fail = 0; const check = (label: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${info !== '' ? `  (${String(info).slice(0, 230)})` : ''}`); };
let psd = ''; const slow: Array<[string, number]> = [];
/** Uncompressed 16-bit little-endian TIFF with any number of channels (sharp stops at a few), returned interleaved. */
function readTiff(f: string) { const b = readFileSync(f); if (b.toString('latin1', 0, 2) !== 'II') throw new Error('byte order'); let p = b.readUInt32LE(4); const tag = new Map<number, number[]>();
  for (let i = 0, n = b.readUInt16LE(p); i < n; i++) { const e = p + 2 + i * 12, t = b.readUInt16LE(e + 2), k = b.readUInt32LE(e + 4), sz = t === 3 ? 2 : t === 4 ? 4 : 1; if (t !== 3 && t !== 4) continue; const at = k * sz <= 4 ? e + 8 : b.readUInt32LE(e + 8); tag.set(b.readUInt16LE(e), Array.from({ length: k }, (_, j) => (t === 3 ? b.readUInt16LE(at + j * 2) : b.readUInt32LE(at + j * 4)))); }
  const g = (t: number) => tag.get(t)![0]!, W = g(256), H = g(257), N = g(277); if (g(258) !== 16 || (tag.get(259)?.[0] ?? 1) !== 1) throw new Error('not 16-bit uncompressed');
  const so = tag.get(273)!, sn = tag.get(279)!, whole = so.every((o, i) => !i || o === so[i - 1]! + sn[i - 1]!) && (b.byteOffset + so[0]!) % 2 === 0, buf = whole ? b.subarray(so[0]!, so.at(-1)! + sn.at(-1)!) : Buffer.concat(so.map((o, i) => b.subarray(o, o + sn[i]!))), raw = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2); let px = raw;
  if (tag.get(284)?.[0] === 2) { px = new Uint16Array(W * H * N); for (let k = 0; k < N; k++) for (let i = 0; i < W * H; i++) px[i * N + k] = raw[k * W * H + i]!; }
  if (px.length !== W * H * N) throw new Error(`size ${px.length}`); return { px, W, H, N }; }
try {
  console.log(`== ${path.basename(photo)}`); execFileSync('npx', ['tsx', 'setup.ts', name, '--source', photo], { stdio: 'ignore' });
  const { server, url } = await startService({ port: 8794, signin: false });
  const c = new Client({ name: 'mask-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: (u, i) => fetch(u, { ...i, headers: { ...Object.fromEntries(new Headers(i?.headers as any)), connection: 'close' } }) }));
  const imgs = path.join(dir, 'test-images'); mkdirSync(imgs, { recursive: true }); let n = 0;
  const call = async (t: string, a: object = {}) => { const t0 = performance.now(); const r: any = await c.callTool({ name: t, arguments: a as any }, { timeout: 200000 }); await new Promise((z) => setTimeout(z, 50)); if (/^Photoshop is busy/.test(r.content[0]?.text ?? '')) { fail++; console.log(`FAIL  ${t}: ${r.content[0].text}`); } slow.push([t, Math.round(performance.now() - t0)]); const pics: Buffer[] = r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')); const files = pics.map((b) => { const f = path.join(imgs, `${String(++n).padStart(2, '0')}-${t}.jpg`); writeFileSync(f, b); return f; });
    return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError, pics, files, ms: Math.round(performance.now() - t0), bytes: pics.reduce((s, b) => s + b.length * 4 / 3, 0) }; };
  await call('start_photoshop_editing');
  psd = JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf-8')).ps.path;
  const D = `var d=null; for (var i=0;i<app.documents.length;i++){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) d = app.documents[i]; } catch(e){} } app.activeDocument = d;`;
  const state = () => ps(`${D} var C=[]; for(var i=0;i<d.channels.length;i++) C.push(d.channels[i].name); var L=[]; for(var i=0;i<d.layers.length;i++) L.push(d.layers[i].name); var b='none'; try{b=String(d.selection.bounds);}catch(e){} C.join(',')+'|'+L.join(',')+'|'+d.activeHistoryState.name+'|'+b`);
  /** Independent read-back: flattened copy with every channel, 16-bit, as a TIFF. */
  const readBack = async (layerOnly?: string) => { const f = path.join(dir, 'work', 'readback.tif');
    const names = ps(`${D} var e=d.duplicate('rb',false); ${layerOnly ? `for(var i=e.layers.length-1;i>=0;i--) if(e.layers[i].name!==${JSON.stringify(layerOnly)}) e.layers[i].remove();` : ''} e.flatten(); var N=[]; for(var i=0;i<e.channels.length;i++) N.push(e.channels[i].name); var t=new TiffSaveOptions(); t.imageCompression=TIFFEncoding.NONE; t.alphaChannels=true; t.layers=false; t.byteOrder=ByteOrder.IBM; t.embedColorProfile=true; e.saveAs(File(${JSON.stringify(f)}),t,true); e.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; N.join('|')`).split('|');
    const { px, W, H, N } = readTiff(f); if (N !== names.length) throw new Error(`channels ${N} vs ${names.length}`);
    return { W, H, names, at: (ch: string) => { const k = names.indexOf(ch); if (k < 0) throw new Error(`no channel ${ch}`); return (i: number) => px[i * N + k]! / 65535; }, distinct: (ch: string) => { const k = names.indexOf(ch), s = new Set<number>(); for (let i = k; i < px.length; i += N) s.add(px[i]!); return s.size; }, px, N }; };
  const pxSha = (r: { px: Uint16Array }) => sha(Buffer.from(r.px.buffer, r.px.byteOffset, r.px.byteLength));
  type RB = Awaited<ReturnType<typeof readBack>>;
  const maxDiff = (rb: RB, f: (i: number) => number, g: (i: number) => number) => { let m = 0; for (let i = 0; i < rb.W * rb.H; i++) m = Math.max(m, Math.abs(f(i) - g(i))); return m; };
  const mean = (rb: RB, f: (i: number) => number) => { let t = 0; for (let i = 0; i < rb.W * rb.H; i++) t += f(i); return t / (rb.W * rb.H); };

  check('ChatGPT is told to keep corrections local', /as locally as possible/.test(c.getInstructions() ?? '') && /Global: changes the whole picture/.test((await c.listTools()).tools.find((t) => t.name === 'raw_set_settings')!.description!));
  let r = await call('select_area', { name: 'Subject', area: 'subject' }); check('subject mask', !r.err && r.pics.length === 1, `${r.ms} ms, ${r.t}`);
  r = await call('select_area', { name: 'Background', area: 'background' }); check('background mask', !r.err, `${r.ms} ms`);
  const s0 = state(); r = await call('select_area', { name: 'Sky', area: 'sky' });
  if (spec.sky) check('sky mask', !r.err, `${r.ms} ms, ${r.t}`); else check('no sky: refused, document unchanged', r.err && /no sky/.test(r.t) && state() === s0, r.t);
  const P = spec.people, names = P.map((p) => p.name);
  r = await call('select_objects', { objects: P, overlay_region: { x: Math.max(0, P[0]!.box.x), y: P[0]!.box.y, w: 25, h: 25 } }); check(`${P.length} individual masks in one call`, !r.err && r.pics.length >= 2 && r.bytes < 3 * 2 ** 20, `${r.ms} ms, ${(r.bytes / 2 ** 20).toFixed(2)} MiB, ${r.t}`);
  let rb = await readBack(); const N = rb.W * rb.H;
  const nat = await sharp(r.pics[1]!).metadata(); check('overlay region is at native resolution', Math.abs(nat.width! - rb.W * 0.25) <= 2 && Math.abs(nat.height! - rb.H * 0.25) <= 2 && /native resolution/.test(r.t), `${nat.width} × ${nat.height} for 25% of ${rb.W} × ${rb.H}`);
  { const s = rb.at('Subject'), b = rb.at('Background'); check('background is the exact inverse of the subject', maxDiff(rb, b, (i) => 1 - s(i)) < 0.02, maxDiff(rb, b, (i) => 1 - s(i)).toFixed(4));
    const pp = names.map((x) => rb.at(x)); let over = 0, un = 0, inS = 0, sub = 0; for (let i = 0; i < N; i++) { const on = pp.filter((f) => f(i) > 0.5).length; if (on > 1) over++; if (on) { un++; if (s(i) > 0.5) inS++; } if (s(i) > 0.5) sub++; }
    { const full = /also covered (\d+)%/g, sh = [...r.t.matchAll(full)].map((m) => Number(m[1])), hi = sh.some((v) => v >= 20); check(hi ? 'high overlap: warning comes first, names the masks, adds a close-up' : 'no high overlap: no warning', hi ? /^WARNING: HIGH OVERLAP/.test(r.t) && /Close-up of the shared area/.test(r.t) && r.pics.length === 3 && r.bytes < 3 * 2 ** 20 : !/WARNING/.test(r.t), `${sh.join(', ') || 'none'}; ${(r.bytes / 2 ** 20).toFixed(2)} MiB; ${r.t.slice(0, 160)}`); }
    check('any overlap was reported (under 2% of the smaller mask is ignored)', over / Math.min(...pp.map((f) => { let k = 0; for (let i = 0; i < N; i++) if (f(i) > 0.5) k++; return k; })) < 0.02 || /taken out/.test(r.t)); check('individuals barely overlap (under 2% of their area)', over / un < 0.02, `${(100 * over / un).toFixed(2)}%`); check('individuals lie within the subject (over 90%)', inS / un > 0.9, `${(100 * inS / un).toFixed(1)}%; they cover ${(100 * inS / sub).toFixed(1)}% of it`); }

  // Gradients against the formula; smoothness.
  const lin: Gradient = { type: 'linear', from: { x: 20, y: 10 }, to: { x: 70, y: 60 }, smooth: false, invert: false }, rad: Gradient = { type: 'radial', center: { x: 40, y: 45 }, w: 60, h: 30, solid: 20, smooth: true, invert: true };
  r = await call('gradient_mask', { name: 'Linear', type: 'linear', from: lin.from, to: lin.to, smooth: false }); check('linear gradient', !r.err, `${r.ms} ms ${r.err ? r.t : ''}`);
  r = await call('gradient_mask', { name: 'Radial', type: 'radial', ellipse: { x: 40, y: 45, w: 60, h: 30 }, solid: 20, invert: true }); check('radial gradient, inverted', !r.err, r.err ? r.t : '');
  r = await call('gradient_mask', { name: 'Within', type: 'linear', from: lin.from, to: lin.to, smooth: false, within: 'Background' }); check('gradient within a mask', !r.err, r.err ? r.t : '');
  // Combinations
  r = await call('combine_masks', { name: 'Land', start: 'Background', steps: spec.sky ? [{ op: 'subtract', mask: 'Sky' }] : [{ op: 'subtract', mask: 'Radial' }] }); check('subtract', !r.err, `${r.ms} ms ${r.t}`);
  r = await call('combine_masks', { name: 'Both', start: names[0], steps: [{ op: 'add', mask: names[1] }] }); check('add', !r.err, r.err ? r.t : '');
  const b0 = P[0]!.box, head = { x: b0.x + b0.w / 2, y: b0.y + b0.h * 0.1, w: b0.w * 1.2, h: b0.h * 0.3 };
  await call('make_mask', { name: 'Ellipse', ellipses: [head], skin_tones_only: false, feather_px: 10 });
  r = await call('combine_masks', { name: 'Head', start: 'Ellipse', steps: [{ op: 'intersect', mask: names[0] }] }); check('intersect (one head)', !r.err, r.err ? r.t : '');
  r = await call('combine_masks', { name: 'NotSubject', start: 'Subject', invert_result: true }); check('invert', !r.err, r.err ? r.t : '');
  r = await call('make_mask', { name: 'Skin', ellipses: [head], overlay_region: undefined }); check('ellipse + skin tones still works', !r.err, r.err ? r.t : '');
  rb = await readBack();
  const at = (i: number): [number, number] => [i % rb.W, Math.floor(i / rb.W)], fl = strength(lin, rb.W, rb.H), fr = strength(rad, rb.W, rb.H), A = (x: string) => rb.at(x);
  check('linear matches the formula', maxDiff(rb, A('Linear'), (i) => fl(...at(i))) < 0.003, maxDiff(rb, A('Linear'), (i) => fl(...at(i))).toFixed(5));
  check('radial matches the formula', maxDiff(rb, A('Radial'), (i) => fr(...at(i))) < 0.003, maxDiff(rb, A('Radial'), (i) => fr(...at(i))).toFixed(5));
  check('gradient uses all 256 levels Photoshop selections have', rb.distinct('Linear') >= 250, `${rb.distinct('Linear')} levels`);
  const op = (l: string, got: string, want: (i: number) => number) => { const m = maxDiff(rb, A(got), want); check(`${l}: every pixel as expected`, m < 0.02, m.toFixed(4)); };
  { const l = A('Linear'), bg = A('Background'), sk = A(spec.sky ? 'Sky' : 'Radial'), p1 = A(names[0]!), p2 = A(names[1]!), e = A('Ellipse'), s = A('Subject'); op('within', 'Within', (i) => l(i) * bg(i)); op('subtract', 'Land', (i) => bg(i) * (1 - sk(i))); op('add', 'Both', (i) => p1(i) + p2(i) - p1(i) * p2(i)); op('intersect', 'Head', (i) => e(i) * p1(i)); op('invert', 'NotSubject', (i) => 1 - s(i)); }

  // Edge refinement and feathering
  const softness = (rr: RB, m: string) => { const f = rr.at(m); let k = 0; for (let i = 0; i < rr.W * rr.H; i++) { const v = f(i); if (v > 0.02 && v < 0.98) k++; } return 100 * k / (rr.W * rr.H); };
  for (const x of ['E radius', 'E feather', 'E grow', 'E shrink', 'E smooth', 'E contrast']) await call('combine_masks', { name: x, start: names[0], steps: [{ op: 'add', mask: names[0] }] });
  const ref = [['E radius', { edge: { radius_px: 12 } }], ['E feather', { soften_px: 12 }], ['E grow', { grow_px: 10 }], ['E shrink', { grow_px: -10 }], ['E smooth', { edge: { smooth: 50 } }], ['E contrast', { edge: { contrast: 60 } }]] as const;
  for (const [m, a] of ref) { r = await call('refine_mask', { name: m, ...a }); check(`refine: ${m.slice(2)}`, !r.err, r.err ? r.t : `${r.ms} ms`); }
  rb = await readBack(); const cov = (m: string) => mean(rb, rb.at(m)) * 100, base = cov(names[0]!), sb = softness(rb, names[0]!);
  check('feather softens, keeps the area', softness(rb, 'E feather') > 2 * sb && Math.abs(cov('E feather') - base) < 0.3, `soft ${sb.toFixed(2)}% → ${softness(rb, 'E feather').toFixed(2)}%`);
  check('grow and shrink move the edge', cov('E grow') > base + 0.05 && cov('E shrink') < base - 0.05, `${cov('E shrink').toFixed(2)} < ${base.toFixed(2)} < ${cov('E grow').toFixed(2)}%`);
  check('contrast hardens the edge', softness(rb, 'E contrast') < sb, `soft ${sb.toFixed(2)}% → ${softness(rb, 'E contrast').toFixed(2)}%`);
  check('radius and smooth change the edge only', [1, 2].every((k) => { const m = ['', 'E radius', 'E smooth'][k]!; const d = mean(rb, (i) => Math.abs(rb.at(m)(i) - rb.at(names[0]!)(i))) * 100; return d > 0 && d < 3; }));

  // Adjustments: confined to their masks, non-destructive, independent of one another
  const plain = rb, baseSha = pxSha(await readBack('Background')).slice(0, 12);
  r = await call('local_adjustment', { name: 'Person tone', mask: names[0], brightness: 25, warmth: 6 }); check('adjust one person', !r.err, r.err ? r.t : '');
  let aft = await readBack(); { const m = plain.at(names[0]!); let outside = 0, inside = 0, k = 0; for (let i = 0; i < N; i++) { const dv = Math.abs(aft.px[i * aft.N + 1]! - plain.px[i * plain.N + 1]!) / 65535; if (m(i) === 0) outside = Math.max(outside, dv); else if (m(i) > 0.99) { inside += dv; k++; } } check('nothing outside the mask changes; inside does', outside < 0.0005 && inside / k > 0.02, `outside max ${outside.toFixed(6)}, inside mean ${(inside / k).toFixed(3)}`); }
  await call('local_adjustment', { name: 'Back tone', mask: 'Land', brightness: -15, saturation: 8 });
  const layers = () => state().split('|')[1]!;
  const personHash = async () => { const x = await readBack(); const m = plain.at(names[0]!), l = plain.at('Land'); const h = createHash('sha256'); for (let i = 0; i < N; i += 7) if (m(i) > 0.99 && l(i) === 0) h.update(String(x.px[i * x.N])); return h.digest('hex'); };
  const h1 = await personHash(); r = await call('local_adjustment', { name: 'Back tone', mask: 'Land', brightness: -25 }); check('changing one adjustment leaves the other alone', !r.err && (await personHash()) === h1 && /Person tone - curves/.test(layers()) && /Person tone - color/.test(layers()) && !/Back tone - saturation/.test(layers()), layers());
  check('original pixels untouched under the adjustments', pxSha(await readBack('Background')).slice(0, 12) === baseSha);
  r = await call('select_objects', { objects: [{ name: 'Again', box: P[0]!.box }] }); rb = await readBack(); check('selecting still works over adjustment layers (same person)', !r.err && (() => { const g = rb.at('Again'), p = rb.at(names[0]!); return mean(rb, (i) => Math.max(0, p(i) - g(i))) * 100 < base * 0.05; })(), r.err ? r.t : '');
  r = await call('select_area', { name: 'Subject2', area: 'subject' }); check('subject selection works over adjustment layers', !r.err, r.err ? r.t : '');

  // Inspecting, and failures that must leave everything alone
  const s1 = state();
  r = await call('show_mask', { name: names[0], also: names.slice(1) }); check('show several masks together', !r.err && r.pics.length === 1, r.t);
  r = await call('show_mask', { name: 'Linear', view: 'black_and_white' }); check('show the mask in black and white', !r.err, r.err ? r.t : '');
  r = await call('show_mask', { name: 'Nope' }); check('unknown mask: says which exist', r.err && /Masks: /.test(r.t), r.t);
  r = await call('list_masks'); check('list masks', !r.err && names.every((x) => r.t.includes(x)));
  check('inspecting changes nothing', state() === s1);
  r = await call('combine_masks', { name: 'Empty', start: 'Subject', steps: [{ op: 'intersect', mask: 'Nope' }] }); check('combine with an unknown mask refused', /no mask named Nope/.test(r.t) && r.err && state() === s1, r.t);
  r = await call('combine_masks', { name: 'Empty', start: 'E shrink', steps: [{ op: 'subtract', mask: 'E grow' }] }); check('empty result refused, document unchanged', /nothing is left|nothing was selected|would be empty/.test(r.t) && r.err && state() === s1, r.t);
  r = await call('gradient_mask', { name: 'Bad', type: 'linear' }); check('incomplete gradient refused', r.err && state() === s1, r.t);
  r = await call('select_area', { name: 'Red', area: 'subject' }); check('colour channel name refused', /can't be used/.test(r.t) && r.err && state() === s1, r.t);
  ps(`${D} d.layers[0].visible=false; 1`); r = await call('select_area', { name: 'X', area: 'subject' }); check('hidden layer: selecting refused', r.err && /hidden/.test(r.t), r.t); ps(`${D} d.layers[0].visible=true; 1`);
  r = await call('delete_mask', { name: 'Again' }); check('delete a mask', !r.err && !state().split('|')[0]!.split(',').includes('Again'), r.t);
  r = await call('undo'); check('undo brings it back', !r.err && state().split('|')[0]!.split(',').includes('Again'));
  r = await call('select_objects', { objects: [{ name: 'Again', box: P.at(-1)!.box }] }); rb = await readBack(); check('same name replaces the mask', !r.err && rb.names.filter((x) => x === 'Again').length === 1 && mean(rb, (i) => Math.abs(rb.at('Again')(i) - rb.at(names.at(-1)!)(i))) * 100 < 1, r.err ? r.t : '');
  r = await call('save_and_export'); const jpg = await sharp(path.join(dir, 'out', `${path.parse(photo).name}-PhotoBridge.jpg`)).metadata(); check('save and export: JPEG has no masks, PSD keeps them', !r.err && jpg.channels === 3 && /kept masks \[.*Land/.test(r.t), r.t.split('\n').slice(-1)[0]);
  check('photo used for the test unchanged', sha(readFileSync(photo)) === before);
  { const t = slow.map((x) => x[1]).sort((a, b) => a - b); console.log(`INFO  ${t.length} calls, median ${t[t.length >> 1]} ms, slowest ${slow.sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => `${x[0]} ${x[1]}`).join(', ')} ms`); }
  execFileSync('rm', ['-f', path.join(dir, 'work', 'readback.tif')]);
  await c.close(); server.closeAllConnections(); server.close();
} catch (e) { fail++; console.log('ERROR', e); } finally {
  writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: live }));
  if (psd) try { ps(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`); } catch {}
  console.log(`${pass} passed, ${fail} failed. ${name}; its document closed; active session restored to ${live}.`); process.exit(fail ? 1 : 0);
}
