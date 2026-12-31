// NEFs saved by Nikon Capture NX, whose JPEG inside has another shape than the RAW picture (Ted's batch of 31 Dec 2026 stopped on
// _DSC5193: 3008 × 2318 expected, 3008 × 2000 rendered). Disposable tree in ~/PhotoBridgeTrials/nx-size-tests (replaced on each run); sources
// are copies in ~/PhotoBridgeTrials/nef-probe: N1 = _DSC5193, N2 = _DSC5164 (turned 90°), N3 = _DSC5141. Uses Photoshop:   npx tsx nx-size-test.ts
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const HOME = process.env.HOME!, SRC = path.join(HOME, 'PhotoBridgeTrials/nef-probe'), BASE = path.join(HOME, 'PhotoBridgeTrials/nx-size-tests');
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography')); process.env.PB_IMPORT_WAIT_MS ??= '0';
rmSync(path.join(HOME, 'PhotoBridgeTrials/nx-size-tests'), { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${!ok && info !== '' ? `  (${String(info).slice(0, 900)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const { sha } = await import('./session.ts'), { nefShape } = await import('./nef.ts'), N = ['N1', 'N2', 'N3'], W = (n: string) => `${n}__tdg0f1023d0`;
for (const n of N) { put(J(`Media/Trip/${n}.NEF`), path.join(SRC, `${n}.NEF`)); put(J(`Edit/Active Edits/${W(n)}.NEF`), J(`Media/Trip/${n}.NEF`)); } mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
writeFileSync(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: N.map((n) => ({ sourceAssetId: `asset-${n}`, originalFilename: `${n}.NEF`, originalBasename: n, note: '', exportedFilename: `${W(n)}.NEF` })) }));
const was = N.map((n) => sha(J(`Media/Trip/${n}.NEF`)));
for (const [n, turns] of [['N1', 0], ['N2', 1], ['N3', 0]] as const) { const s = await nefShape(path.join(SRC, `${n}.NEF`)); check(`${n}: the RAW picture's size, not the JPEG's`, s.frame.width === 3008 && s.frame.height === 2000 && s.hiddenTurns === turns, JSON.stringify(s)); }
const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8796, signin: false });
const c = new Client({ name: 'nx-size-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 180000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | ') as string, err: !!r.isError }; };
const file = () => path.join(T, JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session, 'state.json'), st = () => JSON.parse(readFileSync(file(), 'utf-8')), edit = (f: (s: any) => void) => { const s = st(); f(s); writeFileSync(file(), JSON.stringify(s, null, 1)); };
const { Session } = await import('./session.ts'), { Guard } = await import('./guard.ts'), g = new Guard();
/** A session as the earlier version left it, taken up by a restarted service. */
const render = async () => { try { await new Session(file()).ensureRender(); return ''; } catch (e) { return (e as Error).message; } };
try {
  let r = await call('start_batch', { pictures: N }); check('the three photos as a batch', !r.err && /Batch of 3/.test(r.t), r.t);
  const batch = readFileSync(path.join(T, 'batch.json'), 'utf-8');
  // The safeguard: a size already confirmed by a render must be met, and settings must have taken effect.
  edit((s) => { s.frame = { width: 3008, height: 2318 }; s.frameUnconfirmed = false; }); let e = await render();
  check('a confirmed size that Camera Raw does not meet still stops it', /rendered 3008 × 2000 px, expected about 3008 × 2318/.test(e) && st().frame.height === 2318 && !st().render, e);
  // Ted's stopped session: the wrong size noted at the start, not yet confirmed.
  edit((s) => { s.frameUnconfirmed = true; }); e = await render();
  check('a session stopped by the wrong size goes on: size read again, and confirmed by the render', !e && st().frame.height === 2000 && st().frame.width === 3008 && st().frameUnconfirmed === false && !!st().render, e);
  check('… its batch, name and history are as they were', readFileSync(path.join(T, 'batch.json'), 'utf-8') === batch && st().rev === 0 && st().revisions.length === 1);
  // A wrong size in the file itself must not pass: an image whose NEF says something else than what Camera Raw makes.
  const x = st().arw; edit((s) => { s.frame = { width: 3008, height: 2318 }; s.frameUnconfirmed = true; s.render = null; s.arw = x; });
  { const S = new Session(file()), open = S.g.open.bind(S.g); (S.g as any).open = async (...a: any[]) => { const y: any = await (open as any)(...a); return { ...y, h: 1800 }; }; let m = ''; try { await S.ensureRender(); } catch (q) { m = (q as Error).message; }
    check('a render that agrees neither with the noted size nor with the file is refused', /rendered 3008 × 1800 px/.test(m) && st().frameUnconfirmed === true, m); }
} catch (e) { check('no unexpected error', false, (e as Error).stack); }
await g.act('close test documents', `for (var i=app.documents.length-1;i>=0;i--){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(BASE + '/')})===0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } return J(true);`, 60);
check('the originals are unchanged', N.every((n, i) => sha(J(`Media/Trip/${n}.NEF`)) === was[i]));
const { stayAwake } = await import('./batch.ts'); stayAwake(false);
await c.close(); server.closeAllConnections(); server.close(); console.log(`\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
