// Exaggerated-exposure test of the process-version fix, through the MCP tools, on a rehearsal copy put into the live session's pre-fix state.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
import { startService } from './service.ts';
import { sha } from './session.ts';
import { TRIALS } from './store.ts';
sharp.cache(false);
const live = JSON.parse(readFileSync(path.join(TRIALS, 'active.json'), 'utf-8')).session;
const name = `rehearsal-pvfix-${Date.now() % 100000}`;
execFileSync('npx', ['tsx', 'setup.ts', name, '--arw', path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW'), '--sidecar', path.join(TRIALS, 'inputs/DSC02703.slidescan.xmp')], { stdio: 'inherit' });
try {
  // The live session's current sidecar (no process version), as revision 1.
  const sf = path.join(TRIALS, name, 'state.json'), st = JSON.parse(readFileSync(sf, 'utf-8'));
  const old = readFileSync(path.join(TRIALS, 'dsc02703-d1/work/DSC02703.xmp'), 'utf-8');
  writeFileSync(st.xmp, old); st.revisions.push({ n: 1, label: 'pre-fix state copied from the live session', xml: old, at: new Date().toISOString() }); st.rev = 1; st.lastSidecarSha = sha(st.xmp); writeFileSync(sf, JSON.stringify(st, null, 1));
  const { server, url } = await startService({ port: 8797, signin: false });
  const c = new Client({ name: 'fix-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
  const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); const t = r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ');
    const imgs = await Promise.all(r.content.filter((x: any) => x.type === 'image').map(async (x: any) => { const s = await sharp(Buffer.from(x.data, 'base64')).stats(); return s.channels.slice(0, 3).reduce((a: number, ch: any) => a + ch.mean, 0) / 3; }));
    return { t, imgs, err: !!r.isError }; };
  const g = await call('raw_get_settings'); console.log('settings:', g.t.match(/"process_version": "[^"]*"/)?.[0], '| error:', g.err);
  const st2 = JSON.parse(readFileSync(sf, 'utf-8')); console.log('revision added on load:', st2.revisions[st2.rev - 0].label.slice(0, 60));
  const results: Record<string, number> = {};
  for (const [label, args] of [['exposure +0.40', { exposure: 0.4 }], ['exposure +2.00', { exposure: 2 }], ['exposure -1.50', { exposure: -1.5 }], ['exposure +0.40 again', { exposure: 0.4 }], ['contrast +60', { contrast: 60 }], ['shadows -80', { shadows: -80 }]] as const) {
    const r = await call('raw_set_settings', { ...args, preview_long_edge: 1000 }); results[label] = r.imgs[0]; console.log(`${label.padEnd(22)} mean L ${r.imgs[0]?.toFixed(1)} ${r.err ? 'ERROR ' + r.t : ''}`);
  }
  const cmp1 = await call('compare_before_after', { before: 'start' });
  await call('raw_set_settings', { exposure: 1.5, preview_long_edge: 800 });
  const cmp2 = await call('compare_before_after', { before: 'start' });
  console.log(`compare: before ${cmp1.imgs[0].toFixed(1)} / after ${cmp1.imgs[1].toFixed(1)}; after exposure +1.5: before ${cmp2.imgs[0].toFixed(1)} / after ${cmp2.imgs[1].toFixed(1)} (after must change)`);
  const ok = results['exposure +2.00']! - results['exposure +0.40']! > 25 && results['exposure +0.40']! - results['exposure -1.50']! > 25 && Math.abs(results['exposure +0.40 again']! - results['exposure +0.40']!) < 1 && cmp2.imgs[1] - cmp1.imgs[1] > 15;
  console.log(ok ? 'PASS' : 'FAIL');
  await c.close(); server.closeAllConnections(); server.close();
} finally { writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: live })); console.log(`Active session restored to ${live}.`); }
