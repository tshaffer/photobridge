// End-to-end test of a digital photo (HEIC or JPEG) through the MCP tools, on a probe copy (never the original):
//   orientation (upright, matching macOS's own rendering), standard-range rendering (no unintended colour shift or
//   lost highlights against macOS's rendering), warmth/tint/exposure taking effect, crop and straighten directions,
//   and the exported JPEG's metadata and orientation.   npx tsx photo-test.ts <photo file>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
import { startService } from './service.ts';
import { sha } from './session.ts';
import { TRIALS } from './store.ts';
sharp.cache(false);
const src = process.argv[2]; if (!src) throw new Error('usage: photo-test.ts <photo>');
const live = JSON.parse(readFileSync(path.join(TRIALS, 'active.json'), 'utf-8')).session;
const name = `probe-photo-${Date.now() % 100000}`, out = path.join(TRIALS, name, 'test');
const srcSha = sha(src);
execFileSync('npx', ['tsx', 'setup.ts', name, '--source', src], { stdio: 'inherit' });
mkdirSync(out, { recursive: true });
const mk = (...a: string[]) => execFileSync('magick', a, { encoding: 'utf-8' }).trim();
const rmse = (a: string, b: string) => { try { return Number(execFileSync('magick', ['compare', '-metric', 'RMSE', a, b, 'null:'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e: any) { return Number(String(e.stderr).match(/\(([\d.]+)\)/)?.[1] ?? NaN); } };
const stats = async (f: string) => { const s = await sharp(f).stats(); return { r: s.channels[0]!.mean, g: s.channels[1]!.mean, b: s.channels[2]!.mean }; };
const clipped = async (f: string) => { const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true }); let n = 0; for (let i = 0; i < data.length; i += info.channels) if (data[i]! >= 254 && data[i + 1]! >= 254 && data[i + 2]! >= 254) n++; return (100 * n) / (data.length / info.channels); };
let pass = 0, fail = 0, info = 0;
const check = (label: string, ok: boolean, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`); };
const note = (label: string, detail: string) => { info++; console.log(`INFO  ${label}  (${detail})`); };
try {
  const { server, url } = await startService({ port: 8794, signin: false });
  const c = new Client({ name: 'photo-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
  const call = async (tool: string, args: object = {}) => { const r: any = await c.callTool({ name: tool, arguments: args as any }); return { err: !!r.isError, text: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), img: r.content.find((x: any) => x.type === 'image')?.data as string | undefined }; };
  const img = async (tool: string, args: object, file: string) => { const r = await call(tool, args); if (r.err || !r.img) throw new Error(`${tool}: ${r.text}`); const f = path.join(out, file); writeFileSync(f, Buffer.from(r.img, 'base64')); return f; };
  const undo = async () => { const r = await call('undo'); if (r.err) throw new Error(`undo: ${r.text}`); };

  // 1. Orientation and standard-range rendering, against macOS's own rendering of the same file.
  const p0 = await img('preview_whole', { long_edge: 1200 }, 'p0.jpg');
  const [W, H] = mk('identify', '-format', '%w %h', p0).split(' ').map(Number) as [number, number];
  const mac = path.join(out, 'mac.png');
  // Quick Look applies the photo's rotation flag (sips does not). Its image keeps the photo's own profile (Display P3 for iPhones), so convert it to sRGB like the preview.
  execFileSync('qlmanage', ['-t', '-s', '1200', '-o', out, src], { stdio: 'ignore' });
  execFileSync('sips', ['--matchTo', '/System/Library/ColorSync/Profiles/sRGB Profile.icc', path.join(out, `${path.basename(src)}.png`), '--out', mac], { stdio: 'ignore' });
  const macR = path.join(out, 'mac-r.png'); mk(mac, '-depth', '8', '-resize', `${W}x${H}!`, macR);
  const variants: Array<[string, string[]]> = [['upright', []], ['turned 90° cw', ['-rotate', '90']], ['turned 90° ccw', ['-rotate', '-90']], ['turned 180°', ['-rotate', '180']]];
  const scores = variants.map(([label, op]) => { const f = path.join(out, `mac-${label.replace(/\W+/g, '')}.png`); mk(mac, ...op, '-resize', `${W}x${H}!`, f); return [label, rmse(p0, f)] as const; });
  const best = [...scores].sort((a, b) => a[1] - b[1])[0]!;
  check('orientation: PhotoBridge preview is upright like macOS shows it', best[0] === 'upright', scores.map(([l, v]) => `${l} ${v.toFixed(3)}`).join(', '));
  const [a, m] = [await stats(p0), await stats(macR)];
  const shift = Math.max(Math.abs(a.r - m.r), Math.abs(a.g - m.g), Math.abs(a.b - m.b));
  const balance = Math.abs((a.r - a.b) - (m.r - m.b));
  note('rendering vs macOS', `mean RGB ${a.r.toFixed(0)}/${a.g.toFixed(0)}/${a.b.toFixed(0)} against ${m.r.toFixed(0)}/${m.g.toFixed(0)}/${m.b.toFixed(0)}; largest channel difference ${shift.toFixed(1)}; warm-cool balance difference ${balance.toFixed(1)}`);
  check('no unintended colour shift against macOS (warm-cool balance within 8 levels)', balance < 8, balance.toFixed(1));
  // Area by area: averages could hide opposite shifts. 24 × 24 blocks, difference in each channel.
  const small = (f: string) => sharp(f).removeAlpha().resize(24, 24, { fit: 'fill' }).raw().toBuffer();
  const [qa, qm] = [await small(p0), await small(macR)]; const ds = [...qa].map((v, i) => Math.abs(v - qm[i]!)).sort((x, y) => x - y);
  const med = ds[ds.length >> 1]!, p95 = ds[Math.floor(ds.length * 0.95)]!;
  check('colour matches macOS area by area (median within 5, 95% within 15 levels)', med <= 5 && p95 <= 15, `median ${med}, 95% ${p95}, largest ${ds[ds.length - 1]}`);
  const [ca, cm] = [await clipped(p0), await clipped(macR)];
  check('highlights: no more than 1% extra clipped to white against macOS', ca <= cm + 1, `PhotoBridge ${ca.toFixed(2)}%, macOS ${cm.toFixed(2)}%`);

  // 2. Settings take effect.
  const base = await stats(p0);
  const pe = await img('raw_set_settings', { exposure: 1, preview_long_edge: 1200 }, 'exposure.jpg'); const e = await stats(pe);
  check('exposure +1 brightens', (e.r + e.g + e.b) / 3 > (base.r + base.g + base.b) / 3 + 15, `mean ${((base.r + base.g + base.b) / 3).toFixed(0)} → ${((e.r + e.g + e.b) / 3).toFixed(0)}`);
  await undo();
  const pw = await img('raw_set_settings', { warmth: 40, preview_long_edge: 1200 }, 'warmth.jpg'); const w = await stats(pw);
  check('warmth +40 warms (red up against blue)', (w.r - w.b) > (base.r - base.b) + 8, `red-blue ${(base.r - base.b).toFixed(0)} → ${(w.r - w.b).toFixed(0)}`);
  await undo();
  const pt = await img('raw_set_settings', { tint: 40, preview_long_edge: 1200 }, 'tint.jpg'); const t = await stats(pt);
  check('tint +40 moves towards magenta (green down)', (t.r + t.b) / 2 - t.g > (base.r + base.b) / 2 - base.g + 5, `magenta-green ${((base.r + base.b) / 2 - base.g).toFixed(0)} → ${((t.r + t.b) / 2 - t.g).toFixed(0)}`);
  await undo();
  const k = await call('raw_set_settings', { temperature: 5000 }); check('kelvin temperature refused for a photo', k.err && /warmth/.test(k.text), k.text.slice(0, 120));

  // 3. Geometry in display terms.
  for (const e2 of ['left', 'top'] as const) {
    const opp = e2 === 'left' ? 'right' : 'bottom';
    const p = await img('raw_geometry', { crop: { [e2]: 12 }, preview_long_edge: 1200 }, `inset-${e2}.jpg`);
    const [w2, h2] = mk('identify', '-format', '%w %h', p).split(' ').map(Number);
    const reg = (x: string) => x === 'left' ? `${Math.round(W * 0.88)}x${H}+${Math.round(W * 0.12)}+0` : x === 'right' ? `${Math.round(W * 0.88)}x${H}+0+0` : x === 'top' ? `${W}x${Math.round(H * 0.88)}+0+${Math.round(H * 0.12)}` : `${W}x${Math.round(H * 0.88)}+0+0`;
    const exp = path.join(out, `exp-${e2}.png`), wrong = path.join(out, `wrong-${e2}.png`);
    mk(p0, '-crop', reg(e2), '+repage', '-resize', `${w2}x${h2}!`, exp); mk(p0, '-crop', reg(opp), '+repage', '-resize', `${w2}x${h2}!`, wrong);
    const ra = rmse(p, exp), rb = rmse(p, wrong); check(`crop ${e2} 12% removes the ${e2} edge`, ra < rb * 0.6, `${ra.toFixed(4)} against ${rb.toFixed(4)}`);
    await undo();
  }
  // A full-frame photo has no margin: straightening shrinks the crop (the tool says by how much), so the expected views are zoomed to match.
  const sr = await call('raw_geometry', { straighten_degrees: 2, preview_long_edge: 1200 }); if (sr.err || !sr.img) throw new Error(sr.text);
  const p2 = path.join(out, 'straighten.jpg'); writeFileSync(p2, Buffer.from(sr.img, 'base64'));
  const zoom = 100 / Number(sr.text.match(/reduced to ([\d.]+)%/)?.[1] ?? 100);
  const centre = (f: string, o: string, deg: number) => mk(f, ...(deg ? ['-distort', 'SRT', `${zoom} ${deg}`] : []), '-gravity', 'center', '-crop', '50%x50%+0+0', '+repage', '-resize', '400x400!', o);
  const p2r = path.join(out, 'p2r.png'); mk(p2, '-resize', `${W}x${H}!`, p2r);
  const s2 = path.join(out, 's2.png'), cw = path.join(out, 'cw.png'), ccw = path.join(out, 'ccw.png'); centre(p2r, s2, 0); centre(p0, cw, 2); centre(p0, ccw, -2);
  check('straighten +2 turns the picture clockwise', rmse(s2, cw) < rmse(s2, ccw) * 0.8, `${rmse(s2, cw).toFixed(4)} against ${rmse(s2, ccw).toFixed(4)}, crop zoom ${zoom.toFixed(3)}`);
  await undo();

  // 4. Photoshop, export, metadata and orientation of the JPEG.
  await call('raw_set_settings', { exposure: 0.3, preview_long_edge: 800 });
  const ps = await call('start_photoshop_editing'); check('start Photoshop editing', !ps.err, ps.err ? ps.text.slice(0, 200) : '');
  const sv = await call('save_and_export'); check('save and export', !sv.err, sv.err ? sv.text.slice(0, 200) : '');
  console.log(sv.text.split(' | ').join('\n').replace(/^/gm, '      '));
  check('verification reports no problem', !/PROBLEM/.test(sv.text));
  check('original file unchanged', sha(src) === srcSha);
  await c.close(); server.closeAllConnections(); server.close();
} finally {
  writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: live }));
  console.log(`${pass} passed, ${fail} failed${info ? `, ${info} for information` : ''}. Probe session ${name}; active session restored to ${live}.`);
}
