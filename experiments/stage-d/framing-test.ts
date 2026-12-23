// Tests compare_before_after after crops, and the metadata check's tolerance, on disposable copies in a separate folder.
//   npx tsx framing-test.ts <landscape|portrait|slide>     npx tsx framing-test.ts metadata <session>…  (reads finished sessions, changes nothing)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/framing-tests')), which = process.argv[2]!;
mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 300)})` : ''}`); };
const { Session } = await import('./session.ts');
if (which === 'metadata') {
  for (const n of process.argv.slice(3)) {
    const s = new Session(path.join(REAL, n, 'state.json')), dir = path.join(REAL, n, 'out'), jpg = path.join(dir, readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().at(-1)!);
    const l = await s.checkMetadata(jpg); check(`${n}: no false alarm`, !l.some((x) => /PROBLEM/.test(x)), l[0]);
    const tmp = mkdtempSync(path.join(tmpdir(), 'pb-')), f = path.join(tmp, 'x.jpg');
    for (const [label, arg] of [['altitude off by 1 m', '-GPSAltitude+=1'], ['position off by about 1 m', '-GPSLatitude+=0.00001'], ['time off by 1 s', '-DateTimeOriginal+=0:0:1'], ['time zone lost', '-OffsetTimeOriginal='], ['position lost', '-GPSLongitude='], ['exposure time changed', '-ExposureTime+=0.001']]) {
      copyFileSync(jpg, f); execFileSync('/usr/local/bin/exiftool', ['-n', '-q', '-overwrite_original', arg!, f]);
      if (readFileSync(f).equals(readFileSync(jpg))) { console.log(`SKIP     ${label}: the original has no such tag, so there was nothing to change`); continue; } const b = await s.checkMetadata(f); check(`   still caught: ${label}`, /PROBLEM: metadata/.test(b[0]!), b[0]); }
    rmSync(tmp, { recursive: true });
  }
} else {
  const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8798, signin: false });
  const src = { landscape: path.join(HOME, 'PhotoBridgeTrials/remove-tool/flare.HEIC'), portrait: path.join(REAL, 'img8726-d3/work/IMG_8726.HEIC'), slide: path.join(HOME, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW') }[which]!;
  const name = `framing-${which}-${Date.now() % 1e6}`, file = path.join(T, name, 'state.json');
  execFileSync('npx', ['tsx', 'setup.ts', name, '--source', src, ...(which === 'slide' ? ['--sidecar', path.join(REAL, 'inputs/DSC02703.slidescan.xmp')] : [])], { stdio: 'inherit' }); writeFileSync(path.join(T, 'active.json'), JSON.stringify({ session: name }));
  const c = new Client({ name: 'framing-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: (u, i) => fetch(u, { ...i, headers: { ...Object.fromEntries(new Headers(i?.headers as any)), connection: 'close' } }) }));
  const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, pics: r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')) as Buffer[], bytes: JSON.stringify(r).length }; };
  const grey = async (f: string | Buffer, w: number) => { const { data, info } = await sharp(f).resize({ width: w }).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true }); return { d: data, W: info.width, H: info.height }; };
  /** Does the outlined part of the original hold the same picture as the current framing? Tries all ways round; 1 is a perfect match. */
  const match = async (orig: string, cur: string) => {
    const fr = new Session(file).framingChange()!, A = await grey(orig, 1500), B = await grey(cur, 300), k = fr.corners; let best = -1, shifted = -1;
    for (let turn = 0; turn < 4; turn++) for (const flip of [false, true]) for (const off of [0, 0.04]) { const q = [0, 1, 2, 3].map((i) => k[(turn + (flip ? 4 - i : i)) % 4]!); let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let y = 0; y < B.H; y += 2) for (let x = 0; x < B.W; x += 2) { const u = (x + 0.5) / B.W, v = (y + 0.5) / B.H, X = (1 - v) * ((1 - u) * q[0]!.x + u * q[1]!.x) + v * ((1 - u) * q[3]!.x + u * q[2]!.x) + off, Y = (1 - v) * ((1 - u) * q[0]!.y + u * q[1]!.y) + v * ((1 - u) * q[3]!.y + u * q[2]!.y); const i = Math.floor(X * A.W), j = Math.floor(Y * A.H); if (i < 0 || j < 0 || i >= A.W || j >= A.H) continue; const a = A.d[j * A.W + i]!, b = B.d[y * B.W + x]!; n++; sa += a; sb += b; aa += a * a; bb += b * b; ab += a * b; }
      const r = (n * ab - sa * sb) / Math.sqrt((n * aa - sa * sa) * (n * bb - sb * sb)); if (off) shifted = Math.max(shifted, r); else best = Math.max(best, r); }
    return { best, shifted };
  };
  const real = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
  let r = await call('compare_before_after'); check('nothing changed: two pictures, no note about framing', !r.err && r.pics.length === 2 && !/framing has changed/i.test(r.t), r.err ? r.t : '');
  for (const [label, g] of [['crop only', { crop: { right: 15, bottom: 10 } }], ['and straightened', { straighten_degrees: 2.5 }], ['and turned', { rotate: 'cw' }]] as Array<[string, object]>) {
    r = await call('raw_geometry', { ...g, preview_long_edge: 800 }); if (r.err) { check(label, false, r.t); continue; }
    r = await call('compare_before_after'); const orig = r.t.match(/with After: (\S+\.tif)/)?.[1], cur = r.t.match(/ After: (\S+current\.tif)/)?.[1];
    check(`${label}: three pictures, crop share given, says they're identical (a slide keeps its look)`, !r.err && r.pics.length === 3 && /identical here/.test(r.t) && !!orig && !!cur, r.t.match(/the current crop has[^)]*\)/)?.[0] ?? r.t); if (!orig || !cur) continue;
    const m = await match(orig, cur); check('   the outline marks exactly the part that was kept', m.best > 0.97 && m.best - m.shifted > 0.02, `match ${m.best.toFixed(4)}; with the outline moved 4%: ${m.shifted.toFixed(4)}`);
    writeFileSync(path.join(T, `${which}-${label.replace(/\W+/g, '-')}.jpg`), r.pics[0]!);
  }
  const diffTo = async (o: object) => { const z = await call('raw_set_settings', { ...o, preview_long_edge: 800 }); return z.err ? z.t : 'ok'; };
  if (which === 'slide') { const x = () => { const z = JSON.parse(readFileSync(file, 'utf-8')); return z.revisions[z.rev].xml as string; };
    await diffTo({ exposure: 0.4 }); check('one Adobe Color look in the sidecar after several changes', (x().match(/<crs:Look /g) ?? []).length === 1 && /Adobe Color/.test(x()));
    await call('raw_reset_adjustments'); r = await call('compare_before_after'); check('reset: back to the look it started with', /identical here/.test(r.t), r.t.slice(0, 200)); }
  const s = new Session(file), fr = s.framingChange()!, kept = Number((r.t.match(/has ([\d.]+)%/) ?? [])[1]); check('the share matches the pixel counts', Math.abs(kept - 100 * fr.share) < 0.1);
  r = await call('raw_set_settings', { exposure: 0.4, preview_long_edge: 800 }); r = await call('compare_before_after', { long_edge: 1600 }); check('crop and tone: not called identical; the answer fits', r.pics.length === 3 && !/identical here/.test(r.t) && r.bytes < 3.1 * (1 << 20), `${Math.round(r.bytes / 1024)} KB`);
  r = await call('compare_before_after', { region: { x: 40, y: 40, w: 15, h: 15 } }); check('a region: two pictures, with the note', r.pics.length === 2 && /framing has changed/i.test(r.t));
  r = await call('start_photoshop_editing'); r = await call('compare_before_after'); check('in Photoshop editing: the original framing is still shown', !r.err && r.pics.length === 3, r.err ? r.t : '');
  r = await call('compare_before_after', { before: 'photoshop_start' }); check('against Photoshop start: two pictures, no note', r.pics.length === 2 && !/framing has changed/i.test(r.t), r.err ? r.t : '');
  r = await call('save_and_export'); check('save and export: no problem reported', !r.err && !/PROBLEM/.test(r.t), r.t.slice(0, 900)); check('the real active session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === real);
  const psd = JSON.parse(readFileSync(file, 'utf-8')).ps?.path; if (psd) execFileSync('osascript', ['-e', `tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript ${JSON.stringify(`for (var i=app.documents.length-1;i>=0;i--){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } catch(e){} } 1`)}`]);
  await c.close(); server.closeAllConnections(); server.close();
}
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
