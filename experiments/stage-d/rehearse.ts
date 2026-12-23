// Rehearses a whole Stage D session through the MCP tools on the active (rehearsal) session, without the tunnel.
//   npx tsx rehearse.ts         (set up a rehearsal session first with setup.ts)
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { APP } from './guard.ts';
import { startService } from './service.ts';
import { Session } from './session.ts';

const s0 = Session.active();
if (!s0.s.name.startsWith('rehearsal')) { console.error('The active session is not a rehearsal session. Stopped.'); process.exit(1); }
const out = path.join(s0.s.dir, 'rehearsal-images'); mkdirSync(out, { recursive: true });
const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 'rehearsal', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const tools = (await c.listTools()).tools.map((t) => t.name);
console.log(`${tools.length} tools: ${tools.join(', ')}`);
let n = 0; const results: Array<{ step: string; ok: boolean; ms: number; mib: number; text: string }> = [];
async function call(step: string, name: string, args: object = {}, expectError = false) {
  const t = performance.now();
  const r = (await c.callTool({ name, arguments: args as Record<string, unknown> })) as any;
  const ms = Math.round(performance.now() - t);
  const text = r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ');
  let bytes = 0;
  for (const x of r.content) if (x.type === 'image') { bytes += x.data.length; writeFileSync(path.join(out, `${String(++n).padStart(2, '0')}-${name}.jpg`), Buffer.from(x.data, 'base64')); }
  const ok = expectError ? !!r.isError : !r.isError;
  results.push({ step, ok, ms, mib: bytes / 2 ** 20, text: text.slice(0, 220) });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${step}: ${ms} ms, ${(bytes / 2 ** 20).toFixed(2)} MiB | ${text.slice(0, 260)}`);
  return { r, text };
}
const raw = (js: string) => new Promise<string>((res) => execFile('/usr/bin/osascript', ['-e', `on run argv\n tell application "${APP}" to do javascript (item 1 of argv)\nend run`, js], (e, o) => res(e ? 'ERR' : o.trim())));

await call('status', 'session_status');
await call('settings', 'raw_get_settings');
await call('first preview', 'preview_whole');
await call('global settings', 'raw_set_settings', { temperature: 4500, tint: 25, highlights: -60, shadows: 40 });
await call('crop 1% each edge', 'raw_geometry', { crop: { left: 1, top: 1, right: 1, bottom: 1 } });
await call('straighten +1', 'raw_geometry', { straighten_degrees: 1 });
await call('undo straighten', 'undo');
await call('region native', 'preview_region', { region: { x: 25, y: 22, w: 30, h: 25 } });
await call('compare whole vs start', 'compare_before_after', { before: 'start' });
await call('reset adjustments', 'raw_reset_adjustments');
await call('undo reset', 'undo');
await call('photoshop transition', 'start_photoshop_editing');
await call('raw refused in PS phase', 'raw_set_settings', { exposure: 0.3 }, true);
await call('face mask', 'make_mask', { name: 'faces', ellipses: [{ x: 37.5, y: 37.5, w: 27.5, h: 25 }, { x: 58.2, y: 59, w: 21.5, h: 12 }] });
await call('refine mask', 'refine_mask', { name: 'faces', grow_px: 8, soften_px: 6, overlay_region: { x: 20, y: 20, w: 60, h: 50 } });
await call('subject mask on a slide', 'select_area', { name: 'people', area: 'subject' });
await call('faces within the subject', 'combine_masks', { name: 'faces 2', start: 'faces', steps: [{ op: 'intersect', mask: 'people' }] });
await call('face lift 19', 'local_adjustment', { name: 'face lift', mask: 'faces', brightness: 19, warmth: 4, preview_region: { x: 22, y: 24, w: 32, h: 28 } });
await call('face lift 12 (replace)', 'local_adjustment', { name: 'face lift', mask: 'faces', brightness: 12, saturation: -6, preview_region: { x: 22, y: 24, w: 32, h: 28 } });
await call('undo to 19', 'undo');
await call('compare region vs PS start', 'compare_before_after', { before: 'photoshop_start', region: { x: 22, y: 24, w: 32, h: 28 } });
// Ted changes the document by hand: PhotoBridge must refuse, then adopt on request.
const ps = Session.active().s.ps!;
await raw(`var d=null; for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===${ps.docId}) d=app.documents[i]; app.activeDocument=d; var l=d.artLayers.add(); l.name='Ted by hand'; 'ok'`);
await call('edit after hand change refused', 'local_adjustment', { name: 'global warm', warmth: 3 }, true);
await call('adopt outside change', 'adopt_outside_changes');
await call('global warm after adopt', 'local_adjustment', { name: 'global warm', warmth: 3 });
await call('dustmagic auto start', 'dustmagic_start', { mode: 'auto' });
await new Promise((r) => setTimeout(r, 8000));
let f = await call('dustmagic finish', 'dustmagic_finish', { wait_seconds: 50 });
while (/still open/.test(f.text)) f = await call('dustmagic finish again', 'dustmagic_finish', { wait_seconds: 50 });
await call('save and export', 'save_and_export');
await call('verify', 'verify_files');
await call('log manual op', 'log_manual_operation', { description: 'rehearsal: simulated hand layer', kind: 'mechanical' });
await call('final status', 'session_status');
writeFileSync(path.join(s0.s.dir, 'rehearsal-results.json'), JSON.stringify(results, null, 1));
console.log(`${results.filter((r) => r.ok).length} of ${results.length} steps as expected; largest response ${Math.max(...results.map((r) => r.mib)).toFixed(2)} MiB.`);
await c.close(); server.closeAllConnections(); server.close();
