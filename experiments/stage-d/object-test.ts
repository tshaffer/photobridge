// Tests remove_object through the MCP tools on a disposable copy of DSC03232:  npx tsx object-test.ts [real]
// Default: a local stand-in for Adobe's server (PB_TEST_FILL), so nothing is uploaded and no credits are used; a crop of the picture, for speed.
// restart [seconds]: only a service restart during a simulated generation, at several moments.
// real: ONE REAL GENERATION on the whole picture. IT UPLOADS PART OF THE PICTURE TO ADOBE and may use a credit: only with Ted's approval.
// Uses its own trial folder and its own service process (restarted during the test), so the active session is not touched.
import { type ChildProcess, execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(HOME, 'PhotoBridgeTrials/remove-object'), T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), PORT = 8799;
process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'trials/tedography'); // deliveries go here, never to the real Tedography folders
if (process.argv[2] === 'serve') { const { startService } = await import('./service.ts'); await startService({ port: PORT, signin: false }); console.log('ready'); await new Promise(() => {}); }
const real = process.argv[2] === 'real', FAKE = path.join(T, 'fake.txt'); mkdirSync(T, { recursive: true }); writeFileSync(FAKE, 'ok');
const SLIDE = '/Volumes/ShMedia/Tedography/Slides/Scans/T006/DSC03232.ARW', LIVE = path.join(REAL, 'dsc03232-20261222-061952/state.json');
const inPreview = () => Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(T)})===0; } catch(e){ return false; } }).length`], { encoding: 'utf-8' }));
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 330)})` : ''}`); };
const ps = (js: string) => execFileSync('osascript', ['-e', 'on run argv', '-e', 'with timeout of 170 seconds', '-e', 'tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript (item 1 of argv)', '-e', 'end timeout', '-e', 'end run', js], { encoding: 'utf-8' }).trim();
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex'), wait = (ms: number) => new Promise((z) => setTimeout(z, ms));
const pid = execFileSync('pgrep', ['-f', 'Adobe Photoshop 2027.app/Contents/MacOS/Adobe Photoshop 2027'], { encoding: 'utf-8' }).split('\n')[0]!;
const net = () => new Promise<Map<string, [number, number]>>((res) => execFile('nettop', ['-x', '-n', '-L', '1', '-p', pid, '-J', 'bytes_in,bytes_out'], (_e, out) => res(new Map(out.split('\n').map((l) => l.split(',')).filter((f) => f[0]!.includes('<->')).map((f) => [f[0]!, [Number(f[1]) || 0, Number(f[2]) || 0]])))));
async function traffic<R>(fn: () => Promise<R>): Promise<{ r: R; sentKB: number; gotKB: number }> {
  const first = await net(), last = new Map(first); let on = true;
  const loop = (async () => { while (on) { for (const [k, v] of await net()) last.set(k, v); await wait(120); } })(); const r = await fn(); await wait(1500); on = false; await loop;
  let i = 0, o = 0; for (const [k, v] of last) { const f = first.get(k) ?? [0, 0]; i += Math.max(0, v[0] - f[0]); o += Math.max(0, v[1] - f[1]); } return { r, sentKB: Math.round(o / 1024), gotKB: Math.round(i / 1024) };
}
let svc: ChildProcess | null = null, c!: Client;
async function up(preview = 'off') { svc = spawn(process.execPath, [...process.execArgv, process.argv[1]!, 'serve'], { env: { ...process.env, STAGE_D_DIR: T, PB_REMOVAL_PREVIEW: preview, ...(real ? {} : { PB_TEST_FILL: `@${FAKE}` }) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((z, no) => { svc!.stdout!.on('data', (d) => /ready/.test(String(d)) && z()); svc!.on('exit', () => no(new Error('service stopped'))); });
  c = new Client({ name: 'object-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`), { fetch: (u, i) => fetch(u, { ...i, headers: { ...Object.fromEntries(new Headers(i?.headers as any)), connection: 'close' } }) })); }
async function down() { const p = svc!; svc = null; p.removeAllListeners('exit'); const gone = new Promise((z) => p.on('exit', z)); p.kill('SIGKILL'); await gone; }
const call = async (n: string, a: object = {}) => { const t = Date.now(), r: any = await c.callTool({ name: n, arguments: a as any }, { timeout: 300000 } as any); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError, pics: r.content.filter((x: any) => x.type === 'image').map((x: any) => Buffer.from(x.data, 'base64')) as Buffer[], bytes: JSON.stringify(r).length, ms: Date.now() - t }; };
const obj = (step: string, a: object = {}) => call('remove_object', { step, ...a });
const code = (r: { t: string }) => /(?:UPLOAD|KEEP) CODE:? ([A-Z0-9]{4})/.exec(r.t)?.[1] ?? '????';
/** generate, then result until it is done, as ChatGPT would. */
const finish = async (first: Promise<any>): Promise<any> => { let r = await first, n = 1; while (/^Still generating/.test(r.t)) { r = await obj('result'); n++; } return { ...r, calls: n }; };
const D = () => `var d=null; for (var i=0;i<app.documents.length;i++){ try { if (app.documents[i].fullName.fsName === ${JSON.stringify(psd)}) d = app.documents[i]; } catch(e){} } if (d) app.activeDocument = d;`;
let psd = ''; const name = `object-${Date.now() % 1e6}`, file = path.join(T, name, 'state.json'), st = () => JSON.parse(readFileSync(file, 'utf-8'));
const look = () => JSON.parse(ps(`${D()} var L=[],h=[]; for (var i=0;i<d.layers.length;i++) L.push('"'+d.layers[i].name+(d.layers[i].visible?'':' HIDDEN')+'"'); for (i=0;i<d.historyStates.length;i++) h.push('"'+d.historyStates[i].name+'"'); '{"layers":['+L.join(',')+'],"hist":['+h.join(',')+'],"at":"'+d.activeHistoryState.name+'"}'`)) as { layers: string[]; hist: string[]; at: string };
/** The picture, 16-bit in its own colours, optionally without the generated layer. */
async function full(without = ''): Promise<string> { const f = path.join(T, 'full.tif');
  ps(`${D()} var c=d.duplicate('pbtest',false); ${without ? `for (var i=c.layers.length-1;i>=0;i--) if (c.layers[i].name===${JSON.stringify(without)}) c.layers[i].remove();` : ''} c.flatten(); while (c.channels.length>3) c.channels[3].remove(); var o=new TiffSaveOptions(); o.imageCompression=TIFFEncoding.NONE; o.layers=false; c.saveAs(new File(${JSON.stringify(f)}),o,true); c.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; 1`);
  return createHash('sha256').update(await sharp(f, { limitInputPixels: false }).toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer()).digest('hex'); }
/** Waits until the removal has been sent. */ const sending = async () => { for (let i = 0; i < 240 && st().removal?.phase !== 'generating'; i++) await wait(250); };
const sent = () => { const f = path.join(T, 'log/generative.jsonl'); return existsSync(f) ? readFileSync(f, 'utf-8').split('\n').filter((l) => l.includes(name) && l.includes('"sent')).length : 0; };
const PEOPLE = [[-4, -4], [16.5, -4], [19, 3], [19, 10.5], [16.8, 12.6], [9, 14], [7.5, 17.2], [3.5, 18.5], [-4, 18.5]], CX = real ? 1 : 0.6, CY = real ? 1 : 0.6;
const polygon = PEOPLE.map(([x, y]) => ({ x: x! / (x! < 0 ? 1 : CX), y: y! / (y! < 0 ? 1 : CY) })), ask = (n = 'man at left', a: object = { polygon }) => obj('propose', { name: n, mask: 'Man', ...a });
const L = 'Removed: man at left', active0 = readFileSync(path.join(REAL, 'active.json'), 'utf-8'), live0 = sha(LIVE), src0 = sha(SLIDE), docs = () => ps(`var a=[]; for (var i=0;i<app.documents.length;i++) a.push(app.documents[i].id+':'+app.documents[i].name+':'+app.documents[i].saved); a.join('|')`), docs0 = docs();
mkdirSync(process.env.PB_TEDOGRAPHY_ROOT, { recursive: true }); const batch = path.join(T, `${name}-batch`); mkdirSync(path.join(batch, 'work'), { recursive: true });
try {
  const xmp = path.join(T, 'DSC03232.slidescan.xmp'); writeFileSync(xmp, JSON.parse(readFileSync(LIVE, 'utf-8')).slideScanXml);
  execFileSync('npx', ['tsx', 'setup.ts', name, '--source', SLIDE, '--sidecar', xmp], { stdio: 'ignore', env: { ...process.env, STAGE_D_DIR: T } });
  const s0 = st(), wx = path.join(batch, 'work/DSC03232.xmp'); writeFileSync(wx, s0.slideScanXml); s0.target = { kind: 'slide', batchDir: batch, workXmp: wx, workXmpSha: sha(wx) }; writeFileSync(file, JSON.stringify(s0)); writeFileSync(path.join(T, 'active.json'), JSON.stringify({ session: name }));
  await up();
  let r: any = await ask(); check('refused in the RAW phase', r.err, r.t);
  r = await call('raw_set_settings', { exposure: 0.2, contrast: -12, highlights: -43, shadows: 65, whites: -13, blacks: 22, temperature: 4800, tint: 7, noise_reduction: 10 }); check('the real picture\'s settings', !r.err, r.err ? r.t : '');
  if (!real) { r = await call('raw_geometry', { crop: { right: 40, bottom: 40 } }); check('cropped for speed', !r.err, r.err ? r.t : ''); }
  r = await call('start_photoshop_editing'); check('start Photoshop editing', !r.err, r.err ? r.t : ''); psd = st().ps.path;
  r = await call('local_adjustment', { name: 'Look', brightness: 10, warmth: 5 }); check('an adjustment above', !r.err, r.err ? r.t : '');
  if (!real) {
    r = await ask('x', {}); check('no such mask: refused', r.err && /No mask/.test(r.t), r.t);
    r = await ask('x', { polygon: [{ x: -5, y: -5 }, { x: 105, y: -5 }, { x: 105, y: 70 }, { x: -5, y: 70 }] }); check('too large: refused', r.err && /at most 35%/.test(r.t), r.t); }
  const tp = await traffic(() => ask()); r = tp.r; check('proposed: reaches the left and top edges, two overlays, nothing sent', !r.err && r.pics.length === 2 && /left and top edge/.test(r.t) && sent() === 0 && tp.sentKB < 60, `${r.ms} ms, sent ${tp.sentKB} KB, ${Math.round(r.bytes / 1024)} KB answer; ${r.t}`); r.pics.forEach((p: Buffer, i: number) => writeFileSync(path.join(T, `overlay-${i + 1}.jpg`), p));
  const p0 = await full(), l0 = look(); let up1 = code(r);
  r = await obj('generate'); check('no code: nothing sent', r.err && sent() === 0, r.t); r = await obj('generate', { code: 'XXXX' }); check('wrong code: nothing sent', r.err && sent() === 0, r.t);
  if (process.argv[2] === 'restart') { // only the restart during a generation, at several moments
    writeFileSync(FAKE, 'slow');
    for (const s of process.argv[3] ? [Number(process.argv[3])] : [0, 1, 3, 8, 15]) { r = await ask('man at left', {}); obj('generate', { code: code(r) }).catch(() => {}); await sending(); await wait(s * 1000); await down(); await up(); if (s === 1) { r = await obj('discard'); check('discard waits while it is still generating', r.err && /still being generated/.test(r.t) && !!st().removal, r.t); }
      r = await finish(obj('result'));
      if (s <= 1 && r.err) { check(`service stopped ${s} s after sending, before Photoshop had the job: says so, picture untouched`, /interrupted before anything was added/.test(r.t) && !st().removal && (await full()) === p0 && look().layers.join() === l0.layers.join(), r.t); continue; }
      check(`service restarted ${s} s after sending: found and checked`, !r.err && /NOT KEPT YET/.test(r.t), `${r.calls} calls; ${r.t.slice(0, 120)}`); r = await obj('discard'); check('discarded: exactly as before', !r.err && (await full()) === p0 && look().layers.join() === l0.layers.join(), r.t); }
    throw new Error('restart part done'); }
  if (!real) {
    r = await call('local_adjustment', { name: 'Other', brightness: 5 }); r = await obj('generate', { code: up1 }); check('an edit after the proposal cancels the code', r.err && /cancelled/.test(r.t) && sent() === 0, r.t); await call('undo');
    for (const [kind, want] of [['error', /server refused/], ['partner', /not Adobe's/], ['stray', /outside the selection/]] as const) { writeFileSync(FAKE, kind); r = await finish(obj('generate', { code: code(await ask('man at left', {})) }));
      const l = look(); check(`${{ error: 'the server fails', partner: 'another company\'s model answers', stray: 'changes outside the selection' }[kind]}: nothing kept, picture exactly as before`, r.err && want.test(r.t) && l.layers.join() === l0.layers.join() && (await full()) === p0, r.t); }
    { const { chosenModel } = await import('./generative.ts'); check('reads the model chosen in Photoshop', chosenModel() === 'me_md', chosenModel());
      const u = (v: string) => Buffer.from(v, 'utf16le'), f = path.join(T, 'prefs.bin'); writeFileSync(f, Buffer.concat([Buffer.from('in_paintingTXET\x0e\0\0\0'), u('nano_banana_2\0')])); const n = sent(); process.env.PB_TEST_PREFS = f; await down(); await up(); r = await ask('man at left', {}); const cp = code(r); r = await obj('generate', { code: cp }); check('another company\'s model is chosen in Photoshop: nothing sent', r.err && /another company/.test(r.t) && sent() === n, r.t); delete process.env.PB_TEST_PREFS; await down(); await up(); }
    writeFileSync(FAKE, 'slow'); const g = obj('generate', { code: code(await ask('man at left', {})) }); await wait(6000); r = await call('local_adjustment', { name: 'Other', brightness: 5 }); check('other edits blocked while generating', r.err && /Blocked/.test(r.t), r.t);
    r = await finish(g); check('and the slow one arrives', !r.err && /NOT KEPT YET/.test(r.t), `${r.ms} ms, ${r.calls} calls`); up1 = '';
  } else {
    const tr = await traffic(() => finish(obj('generate', { code: up1 }))); r = tr.r; appendFileSync(path.join(BASE, 'generations.log'), `${new Date().toISOString()} REAL object-test ${name} sent ${tr.sentKB} KB received ${tr.gotKB} KB\n`);
    check('generated', !r.err && /NOT KEPT YET/.test(r.t), `${r.calls} calls, sent ${tr.sentKB} KB, received ${tr.gotKB} KB, ${Math.round(r.bytes / 1024)} KB answer; ${r.t}`); r.pics.forEach((p: Buffer, i: number) => writeFileSync(path.join(T, `real-1-${i + 1}.jpg`), p));
    const n = st().removal?.alternatives.length ?? 0; check('several alternatives', n > 1, n);
    for (let i = 2; i <= n; i++) { const old = code(r), ta = await traffic(() => obj('alternative', { alternative: i })); r = ta.r; r.pics.forEach((p: Buffer, k: number) => writeFileSync(path.join(T, `real-${i}-${k + 1}.jpg`), p)); check(`alternative ${i}: shown without an upload, new code`, !r.err && ta.sentKB < 60 && code(r) !== old, `sent ${ta.sentKB} KB, ${r.ms} ms`);
      const k = await obj('keep', { code: old }); check('the code for another alternative does not keep this one', k.err, k.t); }
    r = await obj('alternative', { alternative: 1 }); check('back to alternative 1', !r.err, r.err ? r.t : `${r.ms} ms`);
  }
  const ck = code(r); let l = look(); check('its own layer, directly below the adjustments; all visible; pixel layers untouched', l.layers.length === l0.layers.length + 1 && l.layers.at(-2) === L && l.layers.at(-3)!.startsWith('Look') && !l.layers.some((x) => /HIDDEN/.test(x)) && (await full(L)) === p0, l.layers.join(', '));
  for (const [t, a] of [['local_adjustment', { name: 'Other', brightness: 5 }], ['undo', {}], ['request_delivery', {}], ['save_and_export', {}], ['set_aside_session', { reason: 'test' }], ['return_to_raw', { confirm_discard: true }], ['dustmagic_start', {}], ['close_without_delivery', { outcome: 'cancelled', reason: 'test' }]] as const) { r = await call(t, a); check(`${t} waits for Ted's decision`, r.err && /waiting for Ted to keep or discard/.test(r.t), r.t.slice(0, 120)); }
  if (!real) { r = await obj('keep', { code: 'XXXX' }); check('wrong code: not kept', r.err && !!st().removal, r.t);
    await down(); await up('on'); r = await call('session_status'); check('after a service restart it still waits', /waiting for Ted to keep or discard/.test(r.t));
    r = await obj('result'); const rv = path.join(T, name, 'review'), pics = readdirSync(rv).filter((f) => /tif$/.test(f)).sort(), jx = (js: string) => execFileSync('osascript', ['-l', 'JavaScript', '-e', js], { encoding: 'utf-8' }).trim();
    await wait(r.ms > 5000 ? 9000 : 0); const w = JSON.parse(jx(`var o=[]; Application('Preview').windows().forEach(function(w){ try { if (w.document().path().indexOf(${JSON.stringify(rv)})===0) o.push([w.name(), JSON.stringify(w.bounds())]); } catch(e){} }); JSON.stringify(o)`)) as string[][];
    check('original and alternative open on top of each other in Preview, original in front, same size', !r.err && /OPENED FOR TED/.test(r.t) && !/Note:/.test(r.t) && pics.length === 2 && w.length === 2 && /^01-Original/.test(w[0]![0]!) && /^02-Alternative-1/.test(w[1]![0]!) && w[0]![1] === w[1]![1] && sha(path.join(rv, pics[1]!)) === sha(st().removal.alternatives[0].file), `${r.ms} ms, ${JSON.stringify(w)}`);
    r = await obj('keep', { code: 'ZZZZ' }); check('a wrong keep code: refused, and the comparison images stay open', r.err && inPreview() === 2, `${inPreview()} open; ${r.t.slice(0, 120)}`); }
  if (real) {
    const pk = await full(); r = await obj('keep', { code: ck }); check('kept', !r.err, r.err ? r.t : ''); check('after KEEP, PhotoBridge closes its comparison images', /has closed its/.test(r.t) && inPreview() === 0, r.t.slice(-200));
    r = await call('request_delivery'); check('delivery checks pass with real generated content', !r.err && /GENERATED CONTENT/.test(r.t), r.t); const j = st().pending?.jpg;
    if (j) console.log('      JPEG tags about generated content:', execFileSync('exiftool', ['-a', '-G1', '-s', j], { encoding: 'utf-8' }).split('\n').filter((x) => /c2pa|jumbf|firefly|generat|DigitalSource|credential/i.test(x)).join(' | ') || 'none');
    r = await call('undo'); check('undo takes the kept removal back exactly', !r.err && (await full()) === p0 && look().layers.join() === l0.layers.join(), r.t);
    ps(`${D()} d.close(SaveOptions.DONOTSAVECHANGES); app.open(File(${JSON.stringify(psd)})); 1`); check('the saved PSD, reopened, has the kept removal pixel for pixel', look().layers.includes(L) && (await full()) === pk);
  }
  if (!real) { r = await obj('discard'); l = look(); check('discard: exactly as before', !r.err && l.layers.join() === l0.layers.join() && l.at === l0.at && (await full()) === p0 && !st().removal, r.t); check('after the decision, PhotoBridge closes its comparison images', /has closed its 2 comparison windows/.test(r.t) && inPreview() === 0, r.t.slice(-200)); await down(); await up(); }
  if (!real) {
    const again = async (n = 'man at left') => finish(obj('generate', { code: code(await ask(n, {})) })); writeFileSync(FAKE, 'ok');
    r = await again(); r = await obj('keep', { code: code(r) }); check('kept', !r.err && st().removals.length === 1, r.t);
    r = await call('local_adjustment', { name: 'Other', brightness: 5 }); check('editing goes on', !r.err, r.err ? r.t : ''); r = await call('undo'); r = await call('undo'); check('undo takes the kept removal back exactly', !r.err && /man at left/.test(r.t) && (await full()) === p0 && st().removals.length === 0, r.t);
    // The service dies during a generation; Photoshop finishes it alone.
    writeFileSync(FAKE, 'slow'); const cd = code(await ask('man at left', {})); obj('generate', { code: cd }).catch(() => {}); await sending(); await wait(3000); await down(); await up(); r = await finish(obj('result')); check('service restarted during a generation: the result is found and checked', !r.err && /NOT KEPT YET/.test(r.t), r.t.slice(0, 200));
    // The document is closed, unsaved, while the result waits.
    ps(`${D()} d.close(SaveOptions.DONOTSAVECHANGES); 1`); r = await call('start_editing', { name: 'DSC03232' }); check('document closed without saving', true, r.t.slice(0, 400));
    if (st().removal) { const { Session } = await import('./session.ts'); await down(); const S = Session.active(); console.log('      resumed directly:', (await S.resume()).slice(0, 300)); await up(); }
    check('reopened without the unfinished removal, which is forgotten', !st().removal && !look().layers.includes(L), look().layers.join(', '));
    writeFileSync(FAKE, 'ok'); }
  if (!real) {
    r = await call('local_adjustment', { name: 'Look', brightness: 10, warmth: 5 }); r = await ask(); r = await finish(obj('generate', { code: code(r) })); check('a new removal after reopening', !r.err, r.err ? r.t : '');
    const pk = await full(); r = await obj('keep', { code: code(r) }); r = await call('set_aside_session', { reason: 'test' }); check('set aside with the kept removal: saved and closed by PhotoBridge', !r.err && /has closed/.test(r.t) && ps(`${D()} d ? 1 : 0`).trim() === '0', r.t);
    await down(); const { Session } = await import('./session.ts'); const S = Session.active(); console.log('      ', (await S.resume()).slice(0, 200)); await up(); check('resumed: the removal is still there, pixel for pixel', look().layers.includes(L) && (await full()) === pk);
    r = await call('request_delivery'); check('delivery report names the generated content', !r.err && /GENERATED CONTENT/.test(r.t), r.t.slice(0, 200)); r = await call('deliver', { approval_code: /APPROVAL CODE: (\w+)/.exec(r.t)?.[1] ?? 'none' }); check('delivered to the test folder', !r.err, r.t.slice(0, 160));
    const rec = st().delivered?.record; check('delivery record names it', !!rec && /Generative Fill/.test(readFileSync(rec, 'utf-8')) && rec.startsWith(T) && readdirSync(batch).some((f) => /\.jpg$/.test(f)), rec);
  }
} catch (e) { if (!/restart part done/.test(String(e))) check('ran to the end', false, (e as Error).stack); } finally {
  if (svc) await down(); try { ps(`${D()} if (d) d.close(SaveOptions.DONOTSAVECHANGES); 1`); } catch (e) { console.log('close:', String(e).slice(0, 200)); }
  ps(`var x=[]; for (var i=0;i<app.documents.length;i++) if (/^(pb_|pbtest)/.test(app.documents[i].name)) x.push(app.documents[i]); for (i=0;i<x.length;i++) x[i].close(SaveOptions.DONOTSAVECHANGES); 1`);
  check('Ted\'s documents, the live session and the slide are untouched', docs() === docs0 && sha(LIVE) === live0 && sha(SLIDE) === src0 && readFileSync(path.join(REAL, 'active.json'), 'utf-8') === active0, docs());
}
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
