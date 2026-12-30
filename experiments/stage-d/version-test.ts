// Tests starting a NEF photo from a version chosen in Tedography's Display History (version.ts), on a disposable tree laid out like
// Tedography's in ~/PhotoBridgeTrials/version-tests (replaced on each run). Real sessions and ShMedia are not written.
//   npx tsx version-test.ts                the parts that need no Photoshop
//   npx tsx version-test.ts --photoshop    also three edits through the service's own tools, up to a verified import
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp, { type Sharp } from 'sharp';
sharp.cache(false);
const HOME = process.env.HOME!, SRC = path.join(HOME, 'PhotoBridgeTrials/nef-probe'), REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(HOME, 'PhotoBridgeTrials/version-tests'), PS = process.argv.includes('--photoshop');
process.env.PB_IMPORT_WAIT_MS ??= '0'; // no Tedography runs here: imports are imitated
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${!ok && info !== '' ? `  (${String(info).slice(0, 1500)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string) => { mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(from, f); chmodSync(f, 0o644); };
const { sha, Session } = await import('./session.ts'), { resolve, startSession, waitingItems, describeWaiting, knownSessions } = await import('./sitting.ts'), { startChosen, startRevision } = await import('./revise.ts'), { chosenStart, displayOf } = await import('./version.ts');
const realBefore = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const st = (n: string) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const setState = (n: string, f: (s: any) => void) => { const s = st(n); f(s); writeFileSync(path.join(T, n, 'state.json'), JSON.stringify(s, null, 1)); };
const refused = async (f: () => unknown) => { try { await f(); return ''; } catch (e) { return (e as Error).message; } };
const exif = (f: string, ...t: string[]) => JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', ...t.map((x) => `-${x}`), f], { encoding: 'utf-8' }))[0];

// L1: landscape. L6: turned by the camera (orientation 8). H: a HEIC-free stand-in for a photo without a NEF, a plain JPEG.
const W = (n: string) => `${n}__tdg0f1023d0`, NEF = (n: string) => J(`Media/Old/${n}.NEF`), RET = J('Edit/Exported TIFFs'), DISP = J('Media/Old/.tedography-display'), ACTIVE = J('Edit/Active Edits');
for (const n of ['L1', 'L6']) { put(NEF(n), path.join(SRC, `${n}.NEF`)); put(path.join(ACTIVE, `${W(n)}.NEF`), NEF(n)); }
mkdirSync(RET, { recursive: true }); mkdirSync(DISP, { recursive: true });
/** A finished version as Tedography stores it. */
const version = async (n: string, make: (s: Sharp) => Sharp, orientation?: number) => {
  const base = sharp(execFileSync('/usr/local/bin/exiftool', ['-b', '-JpgFromRaw', NEF(n)], { maxBuffer: 1 << 26 })), tmp = path.join(BASE, 'v.jpg');
  await make(base).withMetadata(orientation ? { orientation } : {}).jpeg({ quality: 95 }).toFile(tmp);
  const h = sha(tmp), f = path.join(DISP, `${n}__${h.slice(0, 12)}.jpg`); renameSync(tmp, f); return { h, f, name: `${W(n)}-version-${h.slice(0, 8)}` };
};
const old = await version('L1', (s) => s.resize(1400).modulate({ brightness: 1.1 })), portrait = await version('L6', (s) => s.rotate(270).resize({ height: 1500 })), tagged = await version('L1', (s) => s.resize(1300), 6);
put(J('Media/Old/P.jpg'), old.f); put(path.join(ACTIVE, `${W('P')}.jpg`), old.f);
const manifest = (note = '') => writeFileSync(J('Edit/manifest.json'), JSON.stringify({ entries: ['L1.NEF', 'L6.NEF', 'P.jpg'].map((o) => { const b = path.parse(o); return { sourceAssetId: b.name, originalFilename: o, originalBasename: b.name, note: b.name === 'L1' ? note : '', exportedFilename: `${W(b.name)}${b.ext}`, exportedAt: new Date().toISOString() }; }) }));
manifest('warmer'); const nef1 = sha(NEF('L1')), nef6 = sha(NEF('L6'));
const begin = async (asked: string, name: string) => { const r = resolve(asked); return { r, out: r.revise ? await startRevision(r.item!, name, r.revise) : r.start ? await startChosen(r.item!, name, r.start) : await startSession(r.item!, name) }; };

// ---- Names ----
check('names: version, original, plain', JSON.stringify([chosenStart('x__tdg1a-version-0011aabb'), chosenStart('x-original'), chosenStart('x')]) === JSON.stringify([{ name: 'x__tdg1a', start: { kind: 'version', sha: '0011aabb' } }, { name: 'x', start: { kind: 'original' } }, null]));
check('displayOf finds the one version', displayOf(NEF('L1'), old.h.slice(0, 8)) === old.f);

// ---- From a finished JPEG ----
let { r, out } = await begin(old.name, 'v1'); const s = st('v1');
check('from a JPEG version: started on the JPEG route', s.raw === false && s.startedFrom.kind === 'version' && s.startedFrom.sha === old.h && /\.HEIC$/.test(s.arw) && s.phase === 'raw', out);
check('   the NEF stays the original; the photo stays the same one', s.source === NEF('L1') && s.sourceSha === nef1 && s.target.replaces === true && s.target.assetId === 'L1' && s.target.working === W('L1'));
check('   the picture\'s size is the version\'s', s.frame.width === 1400, JSON.stringify(s.frame));
check('   the exact copies are exact', sha(s.exact) === old.h && sha(s.startedFrom.nef) === nef1);
check('   says that it is a finished JPEG', /FINISHED JPEG/.test(out) && /the NEF stays|NEF and the version are kept/.test(out), out);
check('   the library JPEG is not shown as the picture to match', !s.libraryJpeg);
{ const x = new Session(path.join(T, 'v1/state.json')); check('   metadata comes from the NEF', x.metaSource === s.startedFrom.nef);
  const o = x.checkOriginals(); check('   NEF and version are re-checked', !o.some((l) => /PROBLEM/.test(l)) && s.protect.some((p: any) => p.path === old.f), o.join('\n'));
  const j = path.join(BASE, 'meta.jpg'); await sharp(old.f).withMetadata().toFile(j); execFileSync('/usr/local/bin/exiftool', ['-overwrite_original', '-DateTimeOriginal=1999:01:01 00:00:00', j], { stdio: 'ignore' }); await x.copyMetadata(j); const m = await x.checkMetadata(j);
  check('   the finished JPEG gets the NEF\'s date, camera and ISO', !m.some((l) => /PROBLEM/.test(l)) && exif(j, 'DateTimeOriginal').DateTimeOriginal === exif(NEF('L1'), 'DateTimeOriginal').DateTimeOriginal, m.join('\n'));
  const keep = readFileSync(old.f); appendFileSync(old.f, 'x'); check('   a version changed meanwhile is reported', x.checkOriginals().some((l) => /PROBLEM/.test(l))); writeFileSync(old.f, keep); }
check('   asked for again: resumed', resolve(old.name).resume?.name === 'v1'); check('   the plain name resumes it too', resolve('L1').resume?.name === 'v1');
check('   another starting point meanwhile: Ted decides', /unfinished edit from another starting point/.test(await refused(() => resolve(`${W('L1')}-original`))) && /another starting point/.test(await refused(() => resolve(tagged.name))));
setState('v1', (x) => { x.closed = { at: 'x', outcome: 'cancelled', reason: '' }; });
await begin(tagged.name, 'v1t'); check('a version with an orientation tag keeps it', st('v1t').orientation0 === 6, st('v1t').orientation0); setState('v1t', (x) => { x.closed = { at: 'x', outcome: 'cancelled', reason: '' }; });
await begin(portrait.name, 'v6'); { const x = st('v6'), y = new Session(path.join(T, 'v6/state.json')), j = path.join(BASE, 'p.jpg'); await sharp(portrait.f).toFile(j); await y.copyMetadata(j); const m = await y.checkMetadata(j);
  check('a portrait version of a turned NEF is not turned twice', x.orientation0 === 1 && x.frame.height === 1500 && !m.some((l) => /PROBLEM/.test(l)), m.join('\n')); }

// ---- Refusals ----
check('unknown version: refused, nothing left behind', /no version of this photo/.test(await refused(() => begin(`${W('L1')}-version-00000000`, 'no1'))) && !existsSync(path.join(T, 'no1')));
{ const keep = readFileSync(old.f); appendFileSync(old.f, 'x'); check('a damaged version: refused', /has changed since Tedography stored it/.test(await refused(() => begin(old.name, 'no2'))) && !existsSync(path.join(T, 'no2'))); writeFileSync(old.f, keep); }
check('a photo without a NEF: refused', /no Nikon RAW file/.test(await refused(() => resolve(`${W('P')}-version-${old.h.slice(0, 8)}`))));
check('a photo that is not waiting: refused', /Nothing waiting matches/.test(await refused(() => resolve('NOPE-version-00112233'))));

// ---- Versions PhotoBridge delivered (from the RAW phase, so Photoshop is not needed) ----
const deliverFake = async (n: string, at: string, img: { h: string; f: string }, jpgName: string, xmpExposure: string) => { // as deliver() leaves it
  const dir = J('PhotoBridge Masters/Digital Photos', W('L1'), n); mkdirSync(dir, { recursive: true });
  const xml = readFileSync(st(n).xmp, 'utf-8').replace('xmlns:crs=', `crs:Exposure2012="${xmpExposure}" xmlns:crs=`), x = path.join(dir, `${W('L1')}.xmp`), rec = path.join(dir, 'record.json'); writeFileSync(x, xml);
  const files = [{ role: 'Camera Raw settings', path: x, sha: sha(x), size: 1 }, { role: 'finished JPEG', path: path.join(RET, jpgName), sha: img.h, size: 1 }]; writeFileSync(rec, JSON.stringify({ files, framing: null, generatedContent: [] }));
  setState(n, (y) => { y.note = 'warmer'; y.delivered = { at, code: n.toUpperCase(), files, record: rec }; });
};
await begin('L1', 'd1'); const one = await version('L1', (x) => x.resize(1500)); await deliverFake('d1', '2026-01-01T00:00:00.000Z', one, `${W('L1')}_edited_photobridge.jpg`, '+0.10');
{ const x = resolve('revise L1'); await startRevision(x.item!, 'd2', x.revise!); } const two = await version('L1', (x) => x.resize(1600)); await deliverFake('d2', '2026-02-01T00:00:00.000Z', two, `${W('L1')}_edited_photobridge_v2.jpg`, '+0.20');
check('"revise" still means the latest version', resolve('revise L1').revise?.name === 'd2'); const msg = await refused(() => resolve('L1'));
check('the plain name of a delivered NEF explains both choices', /"revise L1__/.test(msg) && msg.includes(`"${W('L1')}-original"`), msg);
({ r, out } = await begin(`${W('L1')}-version-${one.h.slice(0, 8)}`, 'd3'));
check('an earlier PhotoBridge version: revised from its own settings', r.revise?.name === 'd1' && st('d3').revision.of === 'd1' && /\+0\.10/.test(readFileSync(st('d3').xmp, 'utf-8')) && /\.NEF$/.test(st('d3').arw), out);
{ const x = new Session(path.join(T, 'd3/state.json')) as any; check('   the next free name is v3', x.photoName(W('L1')) === `${W('L1')}_edited_photobridge_v3.jpg`, x.photoName(W('L1')));
  writeFileSync(path.join(RET, `${W('L1')}_edited.jpg`), 'by hand'); check('   refused while an edit made by hand waits for import', /_edited\.jpg has not been imported/.test(await refused(() => x.noEarlierWaiting()))); rmSync(path.join(RET, `${W('L1')}_edited.jpg`));
  writeFileSync(path.join(RET, `${W('L1')}9_edited.jpg`), 'another photo'); check('   another photo\'s edit doesn\'t matter', !(await refused(() => x.noEarlierWaiting()))); rmSync(path.join(RET, `${W('L1')}9_edited.jpg`)); }
setState('d3', (x) => { x.closed = { at: 'x', outcome: 'cancelled', reason: '' }; });

// ---- The untouched NEF again ----
put(path.join(ACTIVE, `${W('L1')}-version-${old.h.slice(0, 8)}.jpg`), old.f); // Ted is also working on a copy by hand
writeFileSync(path.join(RET, `${W('L1')}_edited.jpg`), 'by hand'); ({ r, out } = await begin(`${W('L1')}-ORIGINAL`, 'o1')); const o = st('o1');
check('from the untouched NEF after a delivery', o.startedFrom.kind === 'original' && /\.NEF$/.test(o.arw) && !/Exposure2012/.test(readFileSync(o.xmp, 'utf-8')) && !o.revision && o.startedFrom.earlier.length === 2, out);
check('   Ted is told what still waits for import', /TELL TED: \S+_edited\.jpg is still waiting/.test(out), out);
check('   his own working copies and returns are not treated as protected files', !o.protect.some((p: any) => /-version-|_edited/.test(p.path)), JSON.stringify(o.protect)); rmSync(path.join(RET, `${W('L1')}_edited.jpg`));
{ const x = new Session(path.join(T, 'o1/state.json')) as any; check('   the next free name is v3', x.photoName(W('L1')) === `${W('L1')}_edited_photobridge_v3.jpg`); }
const list = describeWaiting(null); check('list_waiting: shown as started again; copies of versions are not called his work; names explained', /L1 \(photo[^\n]*untouched NEF again, session o1/.test(list) && !/Beside it/.test(list), list);
check('   resumed by the same name', resolve(`${W('L1')}-original`).resume?.name === 'o1'); setState('o1', (x) => { x.closed = { at: 'x', outcome: 'cancelled', reason: '' }; });
check('   and explains the names once nothing is open', /-version-/.test(describeWaiting(null)));

// ---- Revising an edit that began from a finished JPEG ----
await begin(old.name, 'j1'); const three = await version('L1', (x) => x.resize(1700)); await deliverFake('j1', '2026-03-01T00:00:00.000Z', three, `${W('L1')}_edited_photobridge_v3.jpg`, '+0.30');
{ const x = resolve('revise L1'); await startRevision(x.item!, 'j2', x.revise!); const y = st('j2'); check('its revision starts from that JPEG again, not from the NEF', y.revision.of === 'j1' && y.startedFrom.sha === old.h && y.raw === false && y.frame.width === 1400 && /\+0\.30/.test(readFileSync(y.xmp, 'utf-8')), JSON.stringify(y.startedFrom)); }
setState('j2', (x) => { x.closed = { at: 'x', outcome: 'cancelled', reason: '' }; });
check('the NEFs and versions are unchanged', sha(NEF('L1')) === nef1 && sha(NEF('L6')) === nef6 && sha(old.f) === old.h); void waitingItems; void knownSessions;

if (PS) {
  rmSync(T, { recursive: true, force: true }); mkdirSync(T, { recursive: true }); mkdirSync(path.join(T, 'log')); rmSync(J('PhotoBridge Masters'), { recursive: true, force: true });
  const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client'), { startService } = await import('./service.ts'), { Guard } = await import('./guard.ts'); const { server, url } = await startService({ port: 8799, signin: false }), g = new Guard();
  const c = new Client({ name: 'version-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
  const call = async (n: string, a: object = {}) => { const x: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 300000 } as any); return { t: x.content.filter((y: any) => y.type === 'text').map((y: any) => y.text).join('\n'), err: !!x.isError }; };
  const started = (t: string) => t.match(/Started session (\S+):/)?.[1] ?? '', codeIn = (t: string) => t.match(/APPROVAL CODE: (\w+)/)?.[1] ?? 'none';
  /** Approve, deliver, and store the JPEG as Tedography's Import does. */
  const finish = async (label: string, n: string, jpgName: string) => { const q = await call('request_delivery'), d = await call('deliver', { approval_code: codeIn(q.t) }), f = st(n).delivered?.files.find((x: any) => x.role === 'finished JPEG');
    check(`${label}: delivered as ${jpgName.replace(W('L1'), '…')}`, !d.err && !!f && path.basename(f.path) === jpgName, `${q.t.slice(-900)}\n${d.t}`); if (!f) return '';
    renameSync(f.path, path.join(DISP, `L1__${f.sha.slice(0, 12)}.jpg`)); const i = await call('check_import'); check('   import verified, self-check passed', /VERIFIED/.test(i.t) && /all passed/.test(i.t), i.t); return f.sha as string; };
  try {
    let x = await call('start_editing', { name: old.name }); const a = started(x.t); check('PHOTOSHOP: from a JPEG version', !!a && /FINISHED JPEG/.test(x.t), x.t);
    x = await call('raw_set_settings', { shadows: 15, preview_long_edge: 600 }); check('   Camera Raw settings work', !x.err, x.t); await call('start_photoshop_editing'); x = await call('local_adjustment', { name: 'Lift', brightness: 5 }); check('   a layer', !x.err, x.t);
    const ha = await finish('   first', a, `${W('L1')}_edited_photobridge.jpg`);
    x = await call('start_editing', { name: `${W('L1')}-original` }); const b = started(x.t); check('PHOTOSHOP: from the untouched NEF', !!b && st(b).raw === true, x.t); await call('raw_set_settings', { exposure: 0.2, preview_long_edge: 600 }); await call('start_photoshop_editing');
    const hb = await finish('   second', b, `${W('L1')}_edited_photobridge_v2.jpg`);
    x = await call('start_editing', { name: `${W('L1')}-version-${ha.slice(0, 8)}` }); const d = started(x.t), sd = d ? st(d) : null; check('PHOTOSHOP: from the earlier PhotoBridge version, not the latest', sd?.revision?.of === a && sd.phase === 'photoshop', x.t);
    check('   with its layers', !!sd && (await g.probe(sd.ps.docId, 20)).doc!.layers.some((l) => /Lift/.test(l))); x = await call('local_adjustment', { name: 'Lift', brightness: 9 }); check('   which can be changed', !x.err && /replaced/.test(x.t), x.t);
    await call('return_to_raw', { confirm_discard: true }); await call('start_photoshop_editing'); x = await call('session_status'); check('   back to its settings: still the JPEG, not the NEF', !!sd && st(d).raw === false && !x.err, x.t);
    await finish('   third', d, `${W('L1')}_edited_photobridge_v3.jpg`); check('   every version is still there', [ha, hb, old.h].every((h) => existsSync(path.join(DISP, `L1__${h.slice(0, 12)}.jpg`)) && sha(path.join(DISP, `L1__${h.slice(0, 12)}.jpg`)) === h) && sha(NEF('L1')) === nef1);
    x = await call('start_batch', { pictures: [`${W('L1')}-original`, 'L6'] }); check('a chosen version is refused in a batch', /started by itself/.test(x.t), x.t); await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' });
  } finally {
    await g.act('test: close its own documents', `for (var i=app.documents.length-1;i>=0;i--){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(T)})===0) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); } return J(1);`, 60).catch(() => {});
    const { closeReview } = await import('./preview-review.ts'); for (const n of readdirSync(T).filter((k) => existsSync(path.join(T, k, 'state.json')))) await closeReview(path.join(T, n, 'review')).catch(() => {});
    await c.close(); server.close();
  }
}
check('the real current session is untouched', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realBefore);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
