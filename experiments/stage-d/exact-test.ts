// Tests that the checks of remove_object and remove_spots tell a real change from Photoshop's own conversion noise (exact.ts), through the MCP
// tools on a disposable copy of IMG_3161 with the size and selection that failed on 26 December 2026.   npx tsx exact-test.ts
// Nothing is uploaded: a stand-in takes the place of Adobe's server (PB_TEST_FILL). Closes only documents inside its own folder.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
sharp.cache(false);
const TR = path.join(process.env.HOME!, 'PhotoBridgeTrials'), BASE = path.join(TR, 'exact-tests'), T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true }); const FAKE = path.join(T, 'fake.txt'); writeFileSync(FAKE, 'ok'); process.env.PB_TEST_FILL = `@${FAKE}`; process.env.PB_REMOVAL_PREVIEW = 'off';
const { APP } = await import('./guard.ts'), { exact } = await import('./exact.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 420)})` : ''}`); };
const SRC = path.join(TR, 'stage-d/img3161-20261226-171743/original/IMG_3161.jpg');
for (const f of ['Media/Trip/IMG_3161.jpg', 'Edit/Active Edits/IMG_3161__tdg0f1023d0.jpg']) { mkdirSync(path.dirname(path.join(TED, f)), { recursive: true }); copyFileSync(SRC, path.join(TED, f)); chmodSync(path.join(TED, f), 0o644); }
mkdirSync(path.join(TED, 'Edit/Exported TIFFs'));
writeFileSync(path.join(TED, 'Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [{ sourceAssetId: 'x', originalFilename: 'IMG_3161.jpg', originalBasename: 'IMG_3161', note: '', exportedFilename: 'IMG_3161__tdg0f1023d0.jpg' }] }));
const { startService } = await import('./service.ts'), { server, url } = await startService({ port: 8795, signin: false });
const c = new Client({ name: 'exact-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 200000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError }; };
const state = () => JSON.parse(readFileSync(path.join(T, JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session, 'state.json'), 'utf-8')), code = (t: string) => /(?:UPLOAD|KEEP) CODE:? ([A-Z0-9]{4})/.exec(t)?.[1] ?? '????';
/** Pixels that differ at all, and the largest difference in that file's own units. */
const differ = async (p: string, q: string) => { const A = await exact(p), B = await exact(q); let n = 0, most = 0; for (let i = 0; i < A.d.length; i += 3) { const v = Math.max(...[0, 1, 2].map((k) => Math.abs(A.d[i + k]! - B.d[i + k]!))); if (v) { n++; most = Math.max(most, v); } } return { n, most }; };
const walkers = [[10.61, 4.41], [11.65, 4.24], [12.46, 4.37], [12.79, 5.19], [12.92, 5.97], [13.44, 6.53], [13.37, 7.27], [12.92, 7.23], [13.08, 8.7], [12.63, 9.13], [10.8, 9.1], [10.5, 7]].map(([x, y]) => ({ x, y }));
const people = [walkers, [{ x: 8.1, y: 4 }, { x: 9.2, y: 4 }, { x: 9.2, y: 6.5 }, { x: 8.1, y: 6.5 }], [{ x: 20, y: 4 }, { x: 21, y: 4 }, { x: 21, y: 6 }, { x: 20, y: 6 }], [{ x: 30, y: 4 }, { x: 31, y: 4 }, { x: 31, y: 6 }, { x: 30, y: 6 }]];
const remove = async (kind: string, name: string, polygon: object | null, mask = 'M') => { writeFileSync(FAKE, kind); let r = await call('remove_object', { step: 'propose', name, mask, ...(polygon ? { polygon } : {}) }); if (r.err) return r; r = await call('remove_object', { step: 'generate', code: code(r.t) }); while (!r.err && /^Still generating/.test(r.t)) r = await call('remove_object', { step: 'result' }); return r; };
try {
  let r = await call('start_editing', { name: 'IMG_3161' }); check('starts', !r.err, r.err ? r.t : ''); r = await call('raw_geometry', { straighten_degrees: 2.5 }); r = await call('start_photoshop_editing'); check('into Photoshop', !r.err, r.err ? r.t : '');
  const s = state(), dir = path.join(T, s.name, 'before'), f = (n: string) => path.join(dir, n), { width, height } = await sharp(f('photoshop-start.tif')).metadata(); check('same size as the picture that failed', width === 3081 && height === 2311, `${width} x ${height}`);
  r = await remove('faint', 'Faint', walkers); check('a real but faint change in the very corner that has the noise: refused', r.err && /changed \d+ pixels more than 40 px outside/.test(r.t) && /of 255 levels/.test(r.t) && /picture is as it was before/.test(r.t), r.t);
  const kept = await differ(f('object-before-exact.tif'), f('object-after-exact.tif')); check('the full-precision copies are kept after a refusal, 16-bit', kept.n > 0 && (await exact(f('object-before-exact.tif'))).level === 257, `${kept.n} pixels`);
  r = await remove('stray', 'Stray', walkers); check('a change over the whole picture: refused', r.err && /outside the selection/.test(r.t), r.t);
  r = await remove('ok', 'Walkers', walkers); check('the walkers: accepted, where the old check refused', !r.err, r.err ? r.t : '');
  const old = await differ(f('photoshop-start.tif'), f('object-before.tif')); console.log(`      two 8-bit copies of the untouched picture: ${old.n} pixels differ, by at most ${old.most} (the noise the old check counted)`);
  check('the full-precision copies are gone after a passed check', !existsSync(f('object-before-exact.tif')) && !existsSync(f('object-after-exact.tif')));
  r = await call('remove_object', { step: 'keep', code: code(r.t) }); check('kept', !r.err, r.err ? r.t : '');
  r = await call('polygon_mask', { name: 'People', polygons: people.map((points) => ({ points, subtract: false })) }); check('four separate areas in one mask', !r.err, r.err ? r.t : '');
  r = await remove('ok', 'People', null, 'People'); check('four areas at once: accepted', !r.err, r.err ? r.t : ''); r = await call('remove_object', { step: 'discard' }); check('discarded', !r.err, r.err ? r.t : '');
  r = await call('remove_spots', { spots: [{ x: 50, y: 25, w: 0.8, h: 0.8 }, { x: 99.2, y: 96, w: 0.6, h: 0.8 }] }); check('spots, one of them in the corner: accepted', !r.err, r.err ? r.t : r.t.slice(0, 160));
  r = await call('request_delivery'); check('delivery checks pass', !r.err && /APPROVAL CODE/.test(r.t), r.err ? r.t : ''); r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('closed', !r.err, r.err ? r.t : '');
  check('the photo is unchanged', readFileSync(path.join(TED, 'Media/Trip/IMG_3161.jpg')).equals(readFileSync(SRC)));
} finally {
  execFileSync('/usr/bin/osascript', ['-e', `tell application "${APP}" to do javascript "for (var i=app.documents.length-1;i>=0;i--) { var p=''; try { p=app.documents[i].fullName.fsName } catch(e) {} if (p.indexOf('exact-tests')>=0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } 1"`]);
}
console.log(`\n${pass} passed, ${fail} failed`); await c.close(); server.close(); process.exit(fail ? 1 : 0);
