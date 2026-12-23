// Geometry on a mirrored slide (DSC03190, orientation 4), through the MCP tools on a probe copy: each inset removes the
// named displayed edge, and straighten +2 turns the picture clockwise as displayed. Compares previews with ImageMagick.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startService } from './service.ts';
import { TRIALS } from './store.ts';
const live = JSON.parse(readFileSync(path.join(TRIALS, 'active.json'), 'utf-8')).session;
const name = `probe-mirror-${Date.now() % 100000}`, out = path.join(TRIALS, name, 'test'); 
execFileSync('npx', ['tsx', 'setup.ts', name, '--arw', '/Volumes/ShMedia/Tedography/Slides/Scans/T006/DSC03190.ARW', '--sidecar', path.join(TRIALS, 'inputs/DSC03190.slidescan.xmp')], { stdio: 'inherit' });
mkdirSync(out, { recursive: true });
const mk = (...a: string[]) => execFileSync('magick', a, { encoding: 'utf-8' }).trim();
const rmse = (a: string, b: string) => { try { return Number(execFileSync('magick', ['compare', '-metric', 'RMSE', a, b, 'null:'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e: any) { return Number(String(e.stderr).match(/\(([\d.]+)\)/)?.[1] ?? NaN); } };
let pass = 0, fail = 0;
try {
  const { server, url } = await startService({ port: 8795, signin: false });
  const c = new Client({ name: 'mirror-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
  const img = async (tool: string, args: object, file: string) => { const r: any = await c.callTool({ name: tool, arguments: args as any }); const i = r.content.find((x: any) => x.type === 'image'); if (r.isError || !i) throw new Error(`${tool}: ${r.content.map((x: any) => x.text).join(' ')}`); const f = path.join(out, file); writeFileSync(f, Buffer.from(i.data, 'base64')); return f; };
  const undo = async () => { const r: any = await c.callTool({ name: 'undo', arguments: {} }); if (r.isError) throw new Error('undo failed'); };
  const p0 = await img('preview_whole', { long_edge: 1200 }, 'p0.jpg');
  const [W, H] = mk('identify', '-format', '%w %h', p0).split(' ').map(Number);
  console.log(`displayed ${W} x ${H}`);
  // Each inset: the new preview should match the original with that edge removed, not the opposite edge.
  const opp = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
  const region = (e: string) => e === 'left' ? `${Math.round(W * 0.88)}x${H}+${Math.round(W * 0.12)}+0` : e === 'right' ? `${Math.round(W * 0.88)}x${H}+0+0` : e === 'top' ? `${W}x${Math.round(H * 0.88)}+0+${Math.round(H * 0.12)}` : `${W}x${Math.round(H * 0.88)}+0+0`;
  for (const e of ['left', 'top'] as const) {
    const p = await img('raw_geometry', { crop: { [e]: 12 }, preview_long_edge: 1200 }, `inset-${e}.jpg`);
    const [w, h] = mk('identify', '-format', '%w %h', p).split(' ').map(Number);
    const exp = path.join(out, `exp-${e}.png`), wrong = path.join(out, `wrong-${e}.png`);
    mk(p0, '-crop', region(e), '+repage', '-resize', `${w}x${h}!`, exp); mk(p0, '-crop', region(opp[e]), '+repage', '-resize', `${w}x${h}!`, wrong);
    const a = rmse(p, exp), b = rmse(p, wrong), ok = a < b * 0.6;
    ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  inset ${e} 12%: RMSE ${a.toFixed(4)} against "${e} removed", ${b.toFixed(4)} against "${opp[e]} removed"`);
    await undo();
  }
  // Straighten +2: compare the centre with the original turned 2° clockwise and 2° counter-clockwise.
  const p2 = await img('raw_geometry', { straighten_degrees: 2, preview_long_edge: 1200 }, 'straighten.jpg');
  const [w2, h2] = mk('identify', '-format', '%w %h', p2).split(' ').map(Number);
  const centre = (f: string, o: string, deg: number) => mk(f, ...(deg ? ['-distort', 'SRT', String(deg)] : []), '-gravity', 'center', '-crop', '50%x50%+0+0', '+repage', '-resize', '400x400!', o);
  const s2 = path.join(out, 's2.png'); mk(p2, '-resize', `${W}x${H}!`, path.join(out, 'p2r.png')); centre(path.join(out, 'p2r.png'), s2, 0);
  const cw = path.join(out, 'cw.png'), ccw = path.join(out, 'ccw.png'); centre(p0, cw, 2); centre(p0, ccw, -2);
  const a = rmse(s2, cw), b = rmse(s2, ccw), ok = a < b * 0.8;
  ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  straighten +2: RMSE ${a.toFixed(4)} against clockwise, ${b.toFixed(4)} against counter-clockwise (size ${w2} x ${h2})`);
  await undo();
  for (const [dir, deg] of [['cw', 90], ['ccw', -90]] as const) {
    const pr = await img('raw_geometry', { rotate: dir, preview_long_edge: 1200 }, `rotate-${dir}.jpg`);
    const [wr, hr] = mk('identify', '-format', '%w %h', pr).split(' ').map(Number);
    const exp = path.join(out, `rot-${dir}.png`), wrong = path.join(out, `rot-${dir}-wrong.png`);
    mk(p0, '-rotate', String(deg), '-resize', `${wr}x${hr}!`, exp); mk(p0, '-rotate', String(-deg), '-resize', `${wr}x${hr}!`, wrong);
    const a2 = rmse(pr, exp), b2 = rmse(pr, wrong), ok2 = a2 < b2 * 0.6;
    ok2 ? pass++ : fail++; console.log(`${ok2 ? 'PASS' : 'FAIL'}  rotate ${dir}: RMSE ${a2.toFixed(4)} against ${dir}, ${b2.toFixed(4)} against the other way (${wr} x ${hr})`);
    await undo();
  }
  await c.close(); server.closeAllConnections(); server.close();
} finally { writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: live })); console.log(`${pass} passed, ${fail} failed. Active session restored to ${live}.`); }
