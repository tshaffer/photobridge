// Change E: the self-check must find real damage. Uses copies of two pilot deliveries (a photo and a slide) in a disposable tree,
// damages one thing at a time and puts it back. The real files are only read.   npx tsx selfcheck-test.ts
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync, writeSync, closeSync, ftruncateSync, statSync, chmodSync } from 'node:fs';
import path from 'node:path';
import sharp, { type Sharp } from 'sharp';
const REAL = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d'), BASE = path.join(process.env.HOME!, 'PhotoBridgeTrials/selfcheck-tests'), LIVE = '/Volumes/ShMedia/Tedography';
const TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
rmSync(BASE, { recursive: true, force: true }); mkdirSync(TED, { recursive: true });
const { selfCheck, describeSelfCheck } = await import('./selfcheck.ts');
const { sha } = await import('./session.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 330)})` : ''}`); };
const clone = (a: string, b: string) => { mkdirSync(path.dirname(b), { recursive: true }); execFileSync('/bin/cp', ['-c', a, b]); chmodSync(b, 0o644); };
const bring = (f: string) => { const to = f.replace(LIVE, TED); mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(f, to); chmodSync(to, 0o644); return to; };

/** The delivery as it is on ShMedia, copied into the test tree, with every path pointing there. */
function setUp(name: string) {
  const text = readFileSync(path.join(REAL, name, 'state.json'), 'utf-8'), s = JSON.parse(text.replaceAll(LIVE, TED)), real = JSON.parse(text);
  let jpg = '';
  for (const f of real.delivered.files) {
    if (f.role === 'delivery record') { const to = f.path.replace(LIVE, TED); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, readFileSync(f.path, 'utf-8').replaceAll(LIVE, TED)); s.delivered.files.find((x: any) => x.role === f.role).sha = sha(to); }
    else if (existsSync(f.path)) { const to = bring(f.path); if (f.role === 'finished JPEG') jpg = to; }
    else jpg = bring(path.join(path.dirname(real.source), path.basename(f.path))); // a photo's JPEG, moved by Import
  }
  if (real.prepared && existsSync(real.prepared)) bring(real.prepared);
  if (real.target.kind === 'slide') { const d = path.join(TED, 'Slides/Library/Trash', path.basename(real.target.batchDir), '.tedography-display'); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, `${s.stem}__000000000000.jpg`), 'an earlier display'); }
  return { s, jpg, file: (role: string) => s.delivered.files.find((f: any) => f.role === role).path as string };
}
const P = setUp('img6470-p6'), S = setUp('dsc02826-20261221-171313');
let c = await selfCheck(P.s, P.jpg); check('photo as delivered: all passed', !c.problems.length && !c.questions.length && c.ok.length >= 5, describeSelfCheck(c));
c = await selfCheck(S.s, S.jpg); check('slide as delivered: all passed', !c.problems.length && !c.questions.length && c.ok.length >= 6, [...c.problems, ...c.questions].join(' '));

/** Damages one file, checks what is reported, and puts the file back. */
async function damaged(label: string, X: typeof P, file: string, how: (f: string) => unknown, want: RegExp, kind: 'problems' | 'questions' = 'problems') {
  const keep = `${file}.keep`; clone(file, keep);
  try { await how(file); const r = await selfCheck(X.s, X.jpg); check(label, r[kind].some((x) => want.test(x)) && (kind === 'problems' || !r.problems.length), [...r.problems, ...r.questions].join(' | ') || 'nothing found'); }
  finally { if (existsSync(file)) unlinkSync(file); renameSync(keep, file); }
}
/** Accepts the changed file's new fingerprint, so only the picture comparison can notice. */
const accept = (X: typeof P, role: string) => { const f = X.s.delivered.files.find((x: any) => x.role === role), old = f.sha; f.sha = sha(f.path); return () => { f.sha = old; }; };
const poke = (f: string, at: number, b: Buffer) => { const fd = openSync(f, 'r+'); writeSync(fd, b, 0, b.length, at < 0 ? statSync(f).size + at : at); closeSync(fd); };
const psd = P.file('master PSD'), rec = P.s.delivered.record as string;
await damaged('one byte of the master PSD changed: found', P, psd, (f) => poke(f, 5_000_000, Buffer.from([1, 2, 3])), /master PSD .* is not the file that was delivered/);
await damaged('master PSD missing: found', P, psd, (f) => unlinkSync(f), /master PSD .* is missing/);
await damaged('master PSD cut short: found', P, psd, (f) => { const fd = openSync(f, 'r+'); ftruncateSync(fd, 20_000_000); closeSync(fd); }, /could not be compared with the JPEG/);
await damaged('settings changed: found', P, P.file('Camera Raw settings'), (f) => writeFileSync(f, 'x'), /Camera Raw settings .* is not the file/);
await damaged('delivery record missing: found', P, rec, (f) => unlinkSync(f), /record cannot be read/);
await damaged('delivery record with another approval code: found', P, rec, (f) => writeFileSync(f, readFileSync(f, 'utf-8').replace(/"code": "\w+"/, '"code": "XXXX"')), /wrong about the approval code/);
await damaged('delivery record listing generated content that was never made: found', P, rec, (f) => { const r = JSON.parse(readFileSync(f, 'utf-8')); r.generatedContent = [{}]; writeFileSync(f, JSON.stringify(r)); }, /list of generated content/);
if (P.s.prepared && existsSync(P.s.prepared)) await damaged('prepared copy changed: found', P, P.s.prepared, (f) => writeFileSync(f, 'x'), /prepared copy .* has changed/);

// The JPEG. (That it is byte for byte the delivered one is checkImport's test, in sitting-test.)
const p3 = readdirSync('/System/Library/ColorSync/Profiles').find((n) => /Display P3/.test(n))!;
const remake = async (f: string, g: (x: Sharp) => Sharp) => { const b = await g(sharp(readFileSync(f)).keepIccProfile()).jpeg({ quality: 97, chromaSubsampling: '4:4:4' }).toBuffer(); writeFileSync(f, b); };
await damaged('JPEG cut short: found', P, P.jpg, (f) => { const b = readFileSync(f); writeFileSync(f, b.subarray(0, b.length * 0.6 | 0)); }, /cannot be read completely/);
await damaged('JPEG without a profile: found', P, P.jpg, async (f) => writeFileSync(f, await sharp(readFileSync(f)).jpeg().toBuffer()), /profile is missing/);
await damaged('JPEG in Display P3: found', P, P.jpg, async (f) => writeFileSync(f, await sharp(readFileSync(f)).withIccProfile(path.join('/System/Library/ColorSync/Profiles', p3)).jpeg().toBuffer()), /not sRGB/);
for (const [n, X, want] of [['slide', S, /but Ted approved/], ['photo delivered before framing was recorded', P, /the PSD is .* but the JPEG is/]] as const) await damaged(`JPEG with another crop (${n}): found`, X, X.jpg, (f) => remake(f, (x) => x.extract({ left: 10, top: 0, width: 2300, height: 2200 })), want);
await damaged('an earlier version of the JPEG, slightly darker: found', P, P.jpg, (f) => remake(f, (x) => x.linear(0.98, 0)), /does not show the same picture/);
{ const m = await sharp(P.jpg).metadata(), w = m.width! / 10 | 0; // a retouch in 1% of the picture that only one of the two has
  const patch = await sharp(P.jpg).extract({ left: w, top: w, width: w, height: w }).blur(30).linear(0.9, 0).toBuffer();
  await damaged('a local change in 1% of the picture: found', P, P.jpg, (f) => remake(f, (x) => x.composite([{ input: patch, left: w, top: w }])), /does not show the same picture/); }
{ const keep = readFileSync(P.jpg); await remake(P.jpg, (x) => x); c = await selfCheck(P.s, P.jpg); check('the JPEG merely saved again, looking the same: no false alarm from the picture comparison', !c.problems.length, c.ok.find((x) => /difference/.test(x)) ?? c.problems.join(' ')); writeFileSync(P.jpg, keep); }

// The slide.
{ const f = S.file('master PSD'), keep = `${f}.keep`; renameSync(f, keep); clone(psd, f); const undo = accept(S, 'master PSD');
  c = await selfCheck(S.s, S.jpg); check('slide: the PSD of another picture, with its fingerprint recorded as right: found by looking at the picture', c.problems.some((x) => /could not be compared|does not show the same/.test(x)), c.problems.join(' ')); undo(); unlinkSync(f); renameSync(keep, f); }
await damaged('slide: working sidecar edited later: to look into, not a failure', S, S.file('Camera Raw settings (working sidecar)'), (f) => writeFileSync(f, 'edited in Lightroom'), /was changed after the delivery/, 'questions');
{ const f = path.join(TED, 'Slides/Library/Trash', path.basename(S.s.target.batchDir), '.tedography-display', `${S.s.stem}__000000000000.jpg`), away = path.join(BASE, 'away.jpg');
  renameSync(f, away); c = await selfCheck(S.s, S.jpg); check('slide: no earlier display kept: to look into', c.questions.some((x) => /no earlier display/.test(x)) && !c.problems.length, c.questions.join(' ')); renameSync(away, f); }
{ const d = path.join(TED, 'Edit/Exported TIFFs/.photobridge-partial'); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, '123-x.jpg'), 'half');
  c = await selfCheck(P.s, P.jpg); check('half-written file left behind: to look into', c.questions.some((x) => /unfinished files/.test(x)), c.questions.join(' ')); rmSync(d, { recursive: true }); }
c = await selfCheck(P.s, P.jpg); const c2 = await selfCheck(S.s, S.jpg); check('everything put back: both all passed again', ![c, c2].some((x) => x.problems.length || x.questions.length));
rmSync(BASE, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
