// Tests the production workflow changes A, B, C and F through the service's own tools, on a disposable tree laid out like
// Tedography's in ~/PhotoBridgeTrials/sitting-tests (replaced on each run, kept for inspection). Real sessions and ShMedia are
// only read (stand-in files are copied from earlier trials). Without Photoshop by default:
//   npx tsx sitting-test.ts
// With PB_TEST_PHOTOSHOP=1 it also sets aside and resumes a session in the Photoshop phase (closing and reopening only the PSD
// it made itself).
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), BASE = path.join(HOME, 'PhotoBridgeTrials/sitting-tests');
process.env.PB_IMPORT_WAIT_MS ??= '0'; // no Tedography runs here: imports are imitated
const T = (process.env.STAGE_D_DIR = path.join(BASE, 'trials')), TED = (process.env.PB_TEDOGRAPHY_ROOT = path.join(BASE, 'Tedography'));
const PS = process.env.PB_TEST_PHOTOSHOP === '1';
rmSync(BASE, { recursive: true, force: true }); mkdirSync(T, { recursive: true });
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 500)})` : ''}`); };
const J = (...p: string[]) => path.join(TED, ...p), put = (f: string, from: string | Buffer) => { mkdirSync(path.dirname(f), { recursive: true }); if (typeof from === 'string' && existsSync(from)) { copyFileSync(from, f); chmodSync(f, 0o644); } else writeFileSync(f, from); };
const { Session, sha } = await import('./session.ts');
const realBefore = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
const realJpg = (n: string) => { const d = path.join(REAL, n, 'out'); return path.join(d, readdirSync(d).filter((f) => f.endsWith('.jpg')).sort().at(-1)!); };
const realPsd = (n: string) => { const d = path.join(REAL, n, 'work'); return path.join(d, readdirSync(d).filter((f) => /-PhotoBridge\.psd$/.test(f)).sort().at(-1)!); };
const st = (n: string) => JSON.parse(readFileSync(path.join(T, n, 'state.json'), 'utf-8'));
const active = () => JSON.parse(readFileSync(path.join(T, 'active.json'), 'utf-8')).session as string;
const log = (f: string) => existsSync(path.join(T, 'log', f)) ? readFileSync(path.join(T, 'log', f), 'utf-8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

// The tree: two photos exported from the Edit Queue (one with Ted's work beside it), a PNG export, a slide prepared by
// Prepare RAW for Lightroom, and a slide whose sidecar Lightroom has already changed (not waiting).
const W1 = 'IMG_7171__tdg0f1023d0', W2 = 'IMG_4365__tdg61bf530d';
put(J('Media/Trip/IMG_7171.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC'));
put(J(`Edit/Active Edits/${W1}.HEIC`), J('Media/Trip/IMG_7171.HEIC'));
put(J('Media/Home/IMG_4365.HEIC'), path.join(REAL, 'img8726-d3/work/IMG_8726.HEIC')); // any second photo: delivered sessions keep no pictures (tidy.ts)
put(J(`Edit/Active Edits/${W2}.HEIC`), J('Media/Home/IMG_4365.HEIC'));
put(J(`Edit/Active Edits/${W2}-Edit-1.psd`), 'Ted\'s own work in progress');
put(J('Edit/Active Edits/IMG_0001__tdg00000001.png'), 'a PNG export');
put(J('Edit/manifest.json'), JSON.stringify({ exportedAt: 'x', entries: [
  { sourceAssetId: 'a1', originalFilename: 'IMG_7171.HEIC', originalBasename: 'IMG_7171', note: 'faces too dark', exportedFilename: `${W1}.HEIC`, exportedAt: new Date(Date.now() - 600000).toISOString() },
  { sourceAssetId: 'a2', originalFilename: 'IMG_4365.HEIC', originalBasename: 'IMG_4365', note: '', exportedFilename: `${W2}.HEIC`, exportedAt: new Date(Date.now() - 300000).toISOString() },
  { sourceAssetId: 'a3', originalFilename: 'IMG_0001.png', originalBasename: 'IMG_0001', note: '', exportedFilename: 'IMG_0001__tdg00000001.png' },
  { sourceAssetId: 'a6', originalFilename: 'IMG_0002.HEIC', originalBasename: 'IMG_0002', note: 'two copies', exportedFilename: 'IMG_0002__tdg00000006.HEIC' },
  { sourceAssetId: 'a7', originalFilename: 'IMG_0003.HEIC', originalBasename: 'IMG_0003', note: 'changed since', exportedFilename: 'IMG_0003__tdg00000007.HEIC' },
  { sourceAssetId: 'a4', originalFilename: 'IMG_9999.HEIC', originalBasename: 'IMG_9999', note: '', exportedFilename: 'IMG_9999__tdg00000004.HEIC' }] })); // exported, since tidied away
mkdirSync(J('Edit/Exported TIFFs'), { recursive: true });
put(J('Edit/Active Edits/IMG_0002__tdg00000006.HEIC'), 'photo two'); put(J('Media/A/IMG_0002.HEIC'), 'photo two'); put(J('Media/Trash/IMG_0002.HEIC'), 'photo two');
put(J('Edit/Active Edits/IMG_0003__tdg00000007.HEIC'), 'photo three'); put(J('Media/A/IMG_0003.HEIC'), 'photo three, since changed');
const d9 = new Session(path.join(REAL, 'dsc06763-d9/state.json')); // read only: its starting sidecar
put(J('Slides/Scans/TB/DSC06763.ARW'), path.join(REAL, 'dsc06763-d9/work/DSC06763.ARW'));
put(J('Slides/Library/TB/DSC06763.ARW'), J('Slides/Scans/TB/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.ARW'), J('Slides/Scans/TB/DSC06763.ARW'));
put(J('Slides/Hand Edits/TB/work/DSC06763.xmp'), d9.s.slideScanXml);
put(J('Slides/Hand Edits/TC/work/DSC00001.ARW'), 'a slide Ted edited in Lightroom');
put(J('Slides/Hand Edits/TC/work/DSC00001.xmp'), d9.s.slideScanXml.replace('crs:HasCrop', 'crs:Exposure2012="+0.50"\n    crs:HasCrop'));

const { startService } = await import('./service.ts'); const { server, url } = await startService({ port: 8797, signin: false });
const c = new Client({ name: 'sitting-test', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const call = async (n: string, a: object = {}) => { const r: any = await c.callTool({ name: n, arguments: a as any }); return { t: r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join(' | '), err: !!r.isError }; };
const tools = (await c.listTools()).tools.map((x) => x.name);
check('the four new tools are offered', ['list_waiting', 'start_editing', 'set_aside_session', 'check_import'].every((n) => tools.includes(n)), tools.length);

// ---- A: what is waiting, starting by name ----
let r = await call('list_waiting');
check('list_waiting with no session: both photos, Ted\'s note, the slide; newest first', !r.err && /IMG_4365[\s\S]*IMG_7171 \(photo[^\n]*Ted's note: "faces too dark"/.test(r.t) && /DSC06763 \(slide, batch TB\)/.test(r.t) && /No current session/.test(r.t), r.t);
check('   Ted\'s work beside an export is pointed out', /IMG_4365[^\n]*Beside it in Active Edits: IMG_4365__tdg61bf530d-Edit-1\.psd/.test(r.t) || /Beside it in Active Edits: .*-Edit-1\.psd/.test(r.t), r.t.match(/IMG_4365[^\n]*/)?.[0]);
check('   the PNG export is listed as not supported; the Lightroom-edited slide and the tidied-away export are not listed', /- IMG_0001__tdg00000001\.png: PNG files are not supported yet/.test(r.t) && !/DSC00001|IMG_9999/.test(r.t), r.t);
check('   an export with two identical originals: listed as can\'t start, naming both copies', /- IMG_0002__tdg00000006\.HEIC \(Ted's note: "two copies"\): 2 identical copies of the original in the library \(A\/IMG_0002\.HEIC; Trash\/IMG_0002\.HEIC\)/.test(r.t), r.t.match(/- IMG_0002[^\n]*/)?.[0]);
check('   an export whose original has changed since: listed as can\'t start', /- IMG_0003__tdg00000007\.HEIC[^\n]*no original with the same picture in the library \(1 file named IMG_0003\.HEIC, none with this picture\)/.test(r.t), r.t.match(/- IMG_0003[^\n]*/)?.[0]);
r = await call('start_editing', { name: 'IMG_0002' }); check('   start_editing it: refused with the same reason, nothing made', r.err && /2 identical copies/.test(r.t) && !readdirSync(T).some((n) => n.startsWith('img0002')), r.t);
r = await call('session_status'); check('an editing tool with no session: refused, pointing to list_waiting', r.err && /list_waiting/.test(r.t), r.t);
r = await call('start_editing', { name: 'IMG_0001' }); check('start_editing a PNG: refused', r.err && /not supported/.test(r.t), r.t);
r = await call('start_editing', { name: 'DSC00001' }); check('start_editing something not waiting: refused', r.err && /Nothing waiting matches/.test(r.t), r.t);
r = await call('start_editing', { name: 'img_7171' });
const s1 = r.t.match(/Started session (\S+):/)?.[1] ?? '';
check('start_editing IMG_7171 (any case): started, with Ted\'s note', !r.err && /^img7171-\d{8}-\d{6}$/.test(s1) && /Ted's note in the Edit Queue: "faces too dark"/.test(r.t), r.t);
if (s1) { const s = st(s1);
  check('   every pilot check made: original is the identical library file, export recorded, target set', s.source === J('Media/Trip/IMG_7171.HEIC') && s.prepared === J(`Edit/Active Edits/${W1}.HEIC`) && s.target?.kind === 'photo' && s.target.working === W1, `${s.source} ${s.prepared}`);
  check('   export time and note kept; active.json follows; start logged', !!s.preparedAt && s.note === 'faces too dark' && active() === s1 && log('sessions.jsonl').some((e) => e.event === 'started' && e.session === s1), `${s.preparedAt} ${active()}`); }
execFileSync('npx', ['tsx', 'notes.ts', s1, 'A note while editing.'], { encoding: 'utf-8' });
r = await call('session_status'); check('notes: session_status shows notes for the current session', /"notes_from_claude_code": \[\n\s+"[^"]*A note while editing\."/.test(r.t), r.t.slice(0, 400));
r = await call('session_status'); check('the editing tools now use the new session (no restart)', !r.err && r.t.includes(`"session": "${s1}"`) && /"state": "editing"/.test(r.t) && /"teds_note": "faces too dark"/.test(r.t), r.t.slice(0, 300));
r = await call('start_editing', { name: 'IMG_7171' }); check('start_editing the current picture again: "already current", nothing new', !r.err && /already the current session/.test(r.t) && readdirSync(T).filter((n) => n.startsWith('img7171-')).length === 1, r.t);

// ---- B: one at a time; set aside, switch, resume, cancel ----
r = await call('start_editing', { name: 'IMG_4365' }); check('another picture while this one is unfinished: refused, with the three choices', r.err && /finish it first; set it aside[\s\S]*cancel it/.test(r.t) && active() === s1, r.t);
r = await call('set_aside_session', { reason: 'do the other one first' }); check('set aside (RAW phase)', !r.err && /^Set aside: IMG_7171__tdg0f1023d0 \(RAW phase/.test(r.t) && !!st(s1).setAside, r.t);
r = await call('raw_set_settings', { exposure: 0.2 }); check('editing a set-aside session: refused until resumed', r.err && /is set aside\. Resume it with start_editing/.test(r.t), r.t);
r = await call('session_status'); check('session_status still works and says so', !r.err && /"state": "set aside/.test(r.t), r.t.slice(0, 200));
r = await call('start_editing', { name: 'TB/DSC06763' }); const s2 = r.t.match(/Started session (\S+):/)?.[1] ?? '';
check('start_editing a slide by batch/name while the other is set aside: started', !r.err && /^dsc06763-/.test(s2) && st(s2).target?.kind === 'slide' && active() === s2, r.t);
r = await call('list_waiting'); check('list_waiting shows the set-aside session with its reason, and the current one', /IMG_7171[^\n]*Session img7171-\S+: set aside \("do the other one first"\), RAW phase/.test(r.t) && new RegExp(`Current session: ${s2}`).test(r.t), r.t);
r = await call('start_editing', { name: 'IMG_7171' }); check('resuming the first while the slide is unfinished: refused', r.err && /DSC06763[\s\S]*not finished/.test(r.t), r.t);
r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('cancel the slide', !r.err && /Closed \(cancelled\)/.test(r.t), r.t);
r = await call('start_editing', { name: 'IMG_7171' }); check('now IMG_7171 resumes (same session, not a new one)', !r.err && /^Resumed: IMG_7171__tdg0f1023d0, RAW phase/.test(r.t) && /set aside .*\("do the other one first"\)/.test(r.t) && active() === s1 && !st(s1).setAside, r.t);
r = await call('list_waiting'); check('the cancelled slide is waiting again, with its closed session noted', /DSC06763[^\n]*Not started\. \(1 earlier session closed without delivery\.\)/.test(r.t), r.t.match(/- DSC06763[^\n]*/)?.[0] ?? r.t);
r = await call('set_aside_session', { reason: 'again' }); r = await call('start_editing', { name: 'IMG_4365' }); const s3 = r.t.match(/Started session (\S+):/)?.[1] ?? '';
check('set aside again, then IMG_4365 starts', !r.err && /^img4365-/.test(s3) && active() === s3, r.t);
check('   Ted\'s work beside the export is fingerprinted (protected) by the pilot checks', (st(s3).protect ?? []).some((p: any) => p.path.endsWith('-Edit-1.psd')), (st(s3).protect ?? []).map((p: any) => path.basename(p.path)).join(', '));

// An interrupted delivery (simulated in a session that is not current): no way round it.
const sx = JSON.parse(readFileSync(path.join(T, s2, 'state.json'), 'utf-8')); sx.closed = null; sx.delivering = { code: 'K7Q2', at: new Date().toISOString(), placed: [] };
writeFileSync(path.join(T, s2, 'state.json'), JSON.stringify(sx, null, 1));
r = await call('list_waiting'); check('list_waiting shows an interrupted delivery', /DSC06763[^\n]*interrupted delivery/.test(r.t), r.t.match(/- DSC06763[^\n]*/)?.[0] ?? r.t);
r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); // close IMG_4365 so only the interrupted one blocks
r = await call('start_editing', { name: 'DSC06763' }); check('start_editing a session with an interrupted delivery: refused, no bypass', r.err && /interrupted delivery, which must be resolved first/.test(r.t), r.t);
sx.delivering = null; sx.closed = { at: new Date().toISOString(), outcome: 'cancelled', reason: 'test' }; writeFileSync(path.join(T, s2, 'state.json'), JSON.stringify(sx, null, 1));

// ---- C and F: delivery (stand-in files, as in delivery-test), then the import check ----
{ const s = new Session(path.join(T, s1, 'state.json')); // set aside and not current: the service holds no copy of it
  put(s.p('out', `${s.s.stem}-PhotoBridge.jpg`), realJpg('img7171-d10')); put(s.p('work', `${s.s.stem}-PhotoBridge.psd`), realPsd('img7171-d10'));
  s.s.pending = { code: 'K7Q2', jpg: s.p('out', `${s.s.stem}-PhotoBridge.jpg`), jpgSha: sha(s.p('out', `${s.s.stem}-PhotoBridge.jpg`)), psd: s.p('work', `${s.s.stem}-PhotoBridge.psd`), psdSha: sha(s.p('work', `${s.s.stem}-PhotoBridge.psd`)), rev: s.s.rev, psState: null, at: new Date().toISOString() };
  s.save(); const t = await new Session(s.file).deliver('K7Q2'); check('IMG_7171 delivered (stand-in files)', /Delivered/.test(t), t); }
const del = st(s1).delivered.files.find((f: any) => f.role === 'finished JPEG'), name = path.basename(del.path);
// Clearing the working files (tidy.ts): only once verified. A few more files, as a real session has.
const at1 = (...p: string[]) => path.join(T, s1, ...p), GO = [['before', 'photoshop-start.tif'], ['review', '01-Before.tif'], ['dustmagic', 'x-dm1.tif'], ['out', 'draft.jpg']], STAY = [['work', 'earlier-PhotoBridge.psd'], ['work', 'x.acr'], ['previews', '900-test.jpg'], ['original', 'x.jpg'], ['hand', '1', 'x.HEIC'], ['dustmagic', '_filelist.txt']];
for (const f of [...GO, ...STAY]) put(at1(...f), `stand-in ${f.join('/')}`);
const own1 = [st(s1).arw, at1('work', `${st(s1).stem}-PhotoBridge.psd`), at1('out', `${st(s1).stem}-PhotoBridge.jpg`)], all1 = () => [...own1, ...GO.map((f) => at1(...f))].filter(existsSync).length;
r = await call('check_import', { session: s1 }); check('   not imported yet: no working file is cleared', all1() === 7 && !/Working files/.test(r.t), all1());
r = await call('check_import', { session: s1 }); check('check_import before Import: NOT IMPORTED YET', !r.err && /IMPORT CHECK \(IMG_7171__tdg0f1023d0\): NOT IMPORTED YET\./.test(r.t) && /Import Edited Files/.test(r.t), r.t);
// Tedography imports it by itself a moment later: one call waits for that. (Imitated: the move Tedography makes.)
process.env.PB_IMPORT_WAIT_MS = '1200'; { const t = Date.now(); r = await call('check_import', { session: s1 }); check('no import comes: it gives up after the wait, says so, and names Import Edited Files', /NOT IMPORTED YET/.test(r.t) && /check that Tedography is running/.test(r.t) && Date.now() - t >= 1200 && Date.now() - t < 6000, Date.now() - t); }
process.env.PB_IMPORT_WAIT_MS = '20000'; setTimeout(() => renameSync(del.path, J('Media/Trip', name)), 1500);
{ const t = Date.now(); r = await call('check_import', { session: s1 }); check('it waits for the import, and goes on as soon as it is there', Date.now() - t >= 1400 && Date.now() - t < 12000, Date.now() - t); } process.env.PB_IMPORT_WAIT_MS = '0';
check('after Import: VERIFIED, beside the original, metadata and orientation checked, original unchanged', !r.err && /: VERIFIED\./.test(r.t) && /beside the original/.test(r.t) && /Metadata: \d+ tags match/.test(r.t) && /Orientation: upright once/.test(r.t) && /Original \(.*IMG_7171\.HEIC\): unchanged/.test(r.t), r.t);
check('   verified: the large working files are cleared, the source copy and the delivered PSD included', all1() === 0 && /Working files: PhotoBridge cleared 7 of its own files/.test(r.t) && st(s1).tidied?.files === 7, r.t.match(/Working files.*/)?.[0]);
check('   kept: another PSD (and said so), settings, previews, the exact original, the hand folder, the state', STAY.every((f) => existsSync(at1(...f))) && existsSync(st(s1).xmp) && existsSync(at1('state.json')) && /Kept: work\/earlier-PhotoBridge\.psd \(no identical copy is with the delivered files\)/.test(r.t), r.t.match(/Kept.*/)?.[0]);
check('   nothing on the Tedography side was touched', st(s1).delivered.files.every((f: any) => f.role === 'finished JPEG' ? existsSync(J('Media/Trip', name)) : sha(f.path) === f.sha) && existsSync(st(s1).prepared) && existsSync(st(s1).source));
check('   F: the whole picture is timed, from the export to the import', /Timing: exported → session started [\d.]+ min;[\s\S]*Whole picture: [\d.]+ min\./.test(r.t) && log('sessions.jsonl').some((e) => e.event === 'import checked' && e.outcome === 'verified' && e.timing?.whole > 9), r.t.match(/Timing:.*/)?.[0]);
check('   it says whether Tedography has made its thumbnail', /not made its thumbnail yet/.test(r.t));
check('   E: the self-check passed and says what it does not cover', /Self-check: all passed\./.test(r.t) && /Master PSD \(16-bit\) shows the same picture/.test(r.t) && /Not covered: how the picture looks/.test(r.t), r.t.match(/Self-check[\s\S]*/)?.[0]);
{ const f = st(s1).delivered.files.find((x: any) => x.role === 'master PSD').path, away = `${f}.away`; renameSync(f, away); r = await call('check_import', { session: s1 });
  check('   E: master PSD gone: FAILED, although the import itself matches', /: FAILED\./.test(r.t) && /PROBLEM: master PSD .* is missing/.test(r.t) && log('sessions.jsonl').at(-1).selfCheck.problems.length === 1, r.t.match(/Self-check[\s\S]*/)?.[0]); renameSync(away, f); }
put(J('Derived/thumbnails', `${del.sha}.jpg`), 'thumb'); r = await call('check_import', { session: s1 }); check('   … and when it has', /has made its thumbnail/.test(r.t));
check('   checked again with the working files gone: still VERIFIED, metadata read from the original', /: VERIFIED\./.test(r.t) && /Metadata: \d+ tags match/.test(r.t) && /Working files: already cleared\./.test(r.t), r.t);
copyFileSync(J('Media/Trip', name), del.path); r = await call('check_import', { session: s1 }); check('in Media and still in Exported TIFFs: AMBIGUOUS', /: AMBIGUOUS\./.test(r.t) && /still in Exported TIFFs too/.test(r.t), r.t); unlinkSync(del.path);
const keep = readFileSync(J('Media/Trip', name)); writeFileSync(J('Media/Trip', name), Buffer.concat([keep, Buffer.from('x')]));
r = await call('check_import', { session: s1 }); check('a file with the delivery\'s name but other content: FAILED', /: FAILED\./.test(r.t) && /not its content/.test(r.t), r.t);
unlinkSync(J('Media/Trip', name)); r = await call('check_import', { session: s1 }); check('nowhere to be found: AMBIGUOUS, and it notices Tedography has the content', /: AMBIGUOUS\./.test(r.t) && /Tedography does have a thumbnail/.test(r.t), r.t);
writeFileSync(J('Media/Trip', name), keep);
const orig = readFileSync(J('Media/Trip/IMG_7171.HEIC')); writeFileSync(J('Media/Trip/IMG_7171.HEIC'), Buffer.concat([orig, Buffer.from('x')]));
r = await call('check_import', { session: s1 }); check('the original changed: FAILED, even though the import itself matches', /: FAILED\./.test(r.t) && /PROBLEM: the original/.test(r.t), r.t); writeFileSync(J('Media/Trip/IMG_7171.HEIC'), orig);
// Notes from Claude Code: added with notes.ts while the service runs; shown by check_import, session_status and list_waiting.
execFileSync('npx', ['tsx', 'notes.ts', s1, 'Claude Code checked IMG_7171 independently: all files match; the original is unchanged.'], { encoding: 'utf-8' });
r = await call('check_import', { session: s1 }); check('notes: check_import shows Claude Code\'s note on that picture', /Notes from Claude Code on this picture:\n- [\s\S]*Claude Code checked IMG_7171 independently/.test(r.t), r.t.slice(-200));
r = await call('list_waiting'); check('notes: list_waiting shows recent notes with their session', new RegExp(`Notes from Claude Code \\(last 24 hours[^\\n]*\\n- [^\\n]*\\(${s1}\\): Claude Code checked IMG_7171`).test(r.t), r.t.slice(-250));
let bad = ''; try { execFileSync('npx', ['tsx', 'notes.ts', 'no-such-session', 'x'], { encoding: 'utf-8', stdio: 'pipe' }); } catch (e: any) { bad = String(e.stderr); }
check('notes: refused for a session that does not exist', /No session named/.test(bad), bad.split('\n').find((l) => /No session/.test(l)));
r = await call('list_waiting'); check('a delivered picture is no longer listed', !/- IMG_7171/.test(r.t) && /Not shown: 1 already delivered/.test(r.t), r.t);
r = await call('start_editing', { name: 'IMG_7171' }); check('start_editing a delivered picture: refused', r.err && /already delivered by PhotoBridge/.test(r.t), r.t);
r = await call('check_import', {}); check('check_import on the current session when it has not delivered: refused', r.err && /has not delivered anything/.test(r.t), r.t);

// A slide: delivered, then Replace (Tedography writes .tedography-display/<slide>__<sha12>.jpg).
r = await call('start_editing', { name: 'DSC06763' }); const s4 = r.t.match(/Started session (\S+):/)?.[1] ?? '';
check('the cancelled slide can be started again', !r.err && !!s4 && s4 !== s2, r.t);
r = await call('set_aside_session', {}); r = await call('start_editing', { name: 'IMG_4365' }); // move off it, so it can be delivered here
{ const s = new Session(path.join(T, s4, 'state.json'));
  put(s.p('out', `${s.s.stem}-PhotoBridge.jpg`), realJpg('dsc06763-d9')); put(s.p('work', `${s.s.stem}-PhotoBridge.psd`), realPsd('dsc06763-d9'));
  s.s.pending = { code: 'K7Q2', jpg: s.p('out', `${s.s.stem}-PhotoBridge.jpg`), jpgSha: sha(s.p('out', `${s.s.stem}-PhotoBridge.jpg`)), psd: s.p('work', `${s.s.stem}-PhotoBridge.psd`), psdSha: sha(s.p('work', `${s.s.stem}-PhotoBridge.psd`)), rev: s.s.rev, psState: null, at: new Date().toISOString() };
  s.save(); const t = await new Session(s.file).deliver('K7Q2'); check('slide delivered (stand-in files)', /Delivered/.test(t), t); }
const sj = st(s4).delivered.files.find((f: any) => f.role === 'finished JPEG'), disp = J('Slides/Library/TB/.tedography-display');
r = await call('check_import', { session: s4 }); check('slide before Replace: NOT IMPORTED YET (not replaced)', /: NOT IMPORTED YET\./.test(r.t) && /Use Finished Edit as Display/.test(r.t), r.t);
put(path.join(disp, 'DSC06763__aaaaaaaaaaaa.jpg'), 'an earlier display'); execFileSync('/usr/bin/touch', ['-t', '202601010000', path.join(disp, 'DSC06763__aaaaaaaaaaaa.jpg')]);
put(path.join(disp, `DSC06763__${sj.sha.slice(0, 12)}.jpg`), sj.path);
r = await call('check_import', { session: s4 }); check('after Replace: VERIFIED, and Tedography\'s Library copy is checked too', /: VERIFIED\./.test(r.t) && /Library copy .*: unchanged, identical to the original/.test(r.t) && /Timing: prepared →/.test(r.t), r.t);
put(path.join(disp, 'DSC06763__bbbbbbbbbbbb.jpg'), 'a later display'); r = await call('check_import', { session: s4 }); check('a newer display since: AMBIGUOUS', /: AMBIGUOUS\./.test(r.t) && /newer display/.test(r.t), r.t); unlinkSync(path.join(disp, 'DSC06763__bbbbbbbbbbbb.jpg'));
writeFileSync(J('Slides/Library/TB/DSC06763.ARW'), 'changed'); r = await call('check_import', { session: s4 }); check('Library copy changed: FAILED', /: FAILED\./.test(r.t) && /PROBLEM: Tedography's Library copy/.test(r.t), r.t);
copyFileSync(J('Slides/Scans/TB/DSC06763.ARW'), J('Slides/Library/TB/DSC06763.ARW'));
check('slide: its working files were cleared once verified, its settings kept', !!st(s4).tidied && !existsSync(st(s4).arw) && !readdirSync(path.join(T, s4, 'work')).some((n) => /\.(psd|ARW)$/.test(n)) && existsSync(st(s4).xmp));
{ const { tidy } = await import('./tidy.ts'), x = new Session(path.join(T, s4, 'state.json')), psd = x.p('work', 'x.psd'), master = x.s.delivered!.files.find((f: any) => f.role === 'master PSD')!, tif = x.p('before', 'x.tif');
  copyFileSync(master.path, psd); put(tif, 'x'); renameSync(master.path, `${master.path}.away`);
  let t = await tidy(x); check('tidy: the delivered PSD is not on ShMedia: the Mac\'s copy stays', existsSync(psd) && !existsSync(tif), t); renameSync(`${master.path}.away`, master.path);
  const { record } = await import('./store.ts'); record('fixes.jsonl', { session: x.s.name, event: 'document left open', file: 'x.psd' });
  t = await tidy(x); check('tidy: left open in Photoshop: the PSD stays', existsSync(psd) && /left open in Photoshop/.test(t), t); record('fixes.jsonl', { session: x.s.name, event: 'document closed', file: 'x.psd' });
  t = await tidy(x); check('tidy: closed, and identical to the delivered one: cleared', !existsSync(psd), t);
  put(tif, 'x'); const d = x.s.delivered; x.s.delivered = null; t = await tidy(x); check('tidy: a session that is not delivered is left alone', existsSync(tif) && /not finished/.test(t), t); x.s.delivered = d;
  const dir = x.s.dir; x.s.dir = path.join(T, s1); t = await tidy(x); check('tidy: a session whose folder is not its own is left alone', existsSync(tif) && /not this session's folder/.test(t), t); x.s.dir = dir; }

// ---- B in the Photoshop phase: set aside saves the PSD; resume reopens exactly that file ----
if (PS) {
  r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' });
  put(J('Media/Trip/IMG_7172.HEIC'), path.join(REAL, 'img7171-d10/work/IMG_7171.HEIC')); // a third photo, same pixels
  const m = JSON.parse(readFileSync(J('Edit/manifest.json'), 'utf-8')); m.entries.push({ sourceAssetId: 'a5', originalFilename: 'IMG_7172.HEIC', originalBasename: 'IMG_7172', note: '', exportedFilename: 'IMG_7172__tdg00000005.HEIC' });
  writeFileSync(J('Edit/manifest.json'), JSON.stringify(m)); put(J('Edit/Active Edits/IMG_7172__tdg00000005.HEIC'), J('Media/Trip/IMG_7172.HEIC'));
  r = await call('start_editing', { name: 'IMG_7172' }); const s5 = r.t.match(/Started session (\S+):/)?.[1] ?? ''; check('PS: photo started', !r.err && !!s5, r.t);
  r = await call('raw_set_settings', { exposure: 0.2, preview_long_edge: 800 }); check('PS: a RAW edit', !r.err, r.t.slice(0, 200));
  r = await call('start_photoshop_editing'); check('PS: into Photoshop', !r.err, r.t.slice(0, 200));
  r = await call('local_adjustment', { name: 'Lift', brightness: 6 }); check('PS: a local adjustment', !r.err, r.t.slice(0, 200));
  r = await call('request_delivery'); const code = r.t.match(/APPROVAL CODE: (\w+)/)?.[1]; check('PS: approval code issued', !!code, r.t.slice(-300));
  const { Guard } = await import('./guard.ts'); const g = new Guard();
  const openHere = () => g.read<string[]>(`var a=[]; for (var i=0;i<app.documents.length;i++){ var p=docPath(app.documents[i]); if (p && p.indexOf(${JSON.stringify(T)})===0) a.push(p); } return J(a);`);
  r = await call('set_aside_session', { reason: 'Ted wants another first' }); const ps = st(s5).ps;
  check('PS: set aside saves the PSD, records its fingerprint and cancels the code', !r.err && /was saved\./.test(r.t) && new RegExp(`approval code ${code} is cancelled`).test(r.t) && ps.savedSha === sha(ps.path) && !st(s5).pending, r.t);
  check('PS: … and closes it in Photoshop', /has closed IMG_7172\S*\.psd in Photoshop/.test(r.t) && (await openHere()).length === 0, (await openHere()).join());
  r = await call('start_editing', { name: 'IMG_7172' }); check('PS: resume reopens exactly the saved PSD', !r.err && /Reopened its working document .* exactly as PhotoBridge saved it/.test(r.t), r.t);
  r = await call('deliver', { approval_code: code! }); check('PS: the cancelled code no longer delivers', r.err && /request_delivery first/.test(r.t), r.t);
  r = await call('set_aside_session', {});
  r = await call('start_editing', { name: 'IMG_7172' }); check('PS: and once more', !r.err && /Reopened its working document/.test(r.t), r.t.slice(0, 300));
  r = await call('compare_before_after', { long_edge: 600 }); check('PS: previews work on the reopened document', !r.err, r.t.slice(0, 200));
  r = await call('local_adjustment', { name: 'Lift', brightness: 8 }); check('PS: editing continues (masks and layers are in the PSD)', !r.err && /replaced/.test(r.t), r.t.slice(0, 200));
  check('PS: no reminder to close when nothing was opened', !/close the comparison images/.test(r.t));
  const previews = () => Number(execFileSync('osascript', ['-l', 'JavaScript', '-e', `Application('Preview').documents().filter(function(d){ try { return d.path().indexOf(${JSON.stringify(T)})===0; } catch(e){ return false; } }).length`], { encoding: 'utf-8' }));
  r = await call('compare_before_after', { long_edge: 600, open_in_preview: true }); check('PS: a comparison opens in Preview; ChatGPT is not to ask Ted to close it', !r.err && /Opened in Preview/.test(r.t) && /closes these windows by itself/.test(r.t) && !/TELL TED in your next/.test(r.t) && previews() === 2, r.t.slice(-600));
  check('PS: a comparison of the finished picture: ChatGPT is told to call request_delivery before asking', /call request_delivery now/.test(r.t));
  r = await call('waiting_for_ted', { kind: 'approval', about: 'test' }); check('PS: … and again if it hands over without a code', /call request_delivery now/.test(r.t), r.t);
  r = await call('request_delivery'); const n1 = r.t.match(/APPROVAL CODE: (\w+)/)?.[1];
  check('PS: one approval: the comparison is opened (replacing the earlier one) and the code comes with it, last', !r.err && !!n1 && /Opened in Preview/.test(r.t) && /replacing 2 earlier/.test(r.t) && r.t.indexOf('Opened in Preview') < r.t.indexOf('APPROVAL CODE') && /ONE approval/.test(r.t) && !/call request_delivery now/.test(r.t) && previews() === 2, r.t.slice(-900));
  r = await call('waiting_for_ted', { kind: 'approval', about: 'test' }); check('PS: with a current code: no reminder', !/request_delivery/.test(r.t), r.t);
  r = await call('deliver', { approval_code: 'AAAA' }); check('PS: a wrong code: nothing delivered, and the pictures stay open for Ted', r.err && previews() === 2, r.t);
  r = await call('local_adjustment', { name: 'Lift', brightness: 9 }); r = await call('waiting_for_ted', { kind: 'approval', about: 'test' }); check('PS: Ted asked for a change: the reminder is back', /call request_delivery now/.test(r.t), r.t);
  r = await call('deliver', { approval_code: n1! }); check('PS: … the old code no longer delivers, and the pictures stay open', r.err && /changed after the approval code/.test(r.t) && previews() === 2, r.t);
  r = await call('request_delivery'); check('PS: … and a new code comes with a new comparison', !r.err && /APPROVAL CODE: \w+/.test(r.t) && !r.t.includes(`APPROVAL CODE: ${n1}`) && previews() === 2, r.t.slice(-200));
  r = await call('set_aside_session', {});
  writeFileSync(ps.path, Buffer.concat([readFileSync(ps.path).subarray(0, 1000)])); // the saved PSD damaged on disk…
  await g.act('test: close the PSD it made', `var d = docById(${st(s5).ps.docId}); if (d && docPath(d) === ${JSON.stringify(ps.path)}) d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 60);
  r = await call('start_editing', { name: 'IMG_7172' }); check('PS: a PSD changed since it was saved is not reopened', r.err && /not the file PhotoBridge saved/.test(r.t), r.t);
  // Cancelling: PhotoBridge's own document is saved and closed; one that Ted has worked in stays open.
  r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('PS: cancel with nothing open: fine', !r.err && !/Photoshop/.test(r.t), r.t);
  const again = async () => { await call('start_editing', { name: 'IMG_7172' }); await call('start_photoshop_editing'); return st(active()).ps as { path: string; docId: number }; };
  let p5 = await again(); const h0 = sha(p5.path); r = await call('local_adjustment', { name: 'Unsaved', brightness: 6 });
  r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('PS: cancel saves the working PSD, then closes it', !r.err && /has closed/.test(r.t) && (await openHere()).length === 0 && sha(p5.path) !== h0, r.t);
  p5 = await again(); await g.act('test: Ted changes the document', `var d = docById(${p5.docId}); makeActive(d); d.artLayers.add().name = 'Ted'; return J(true);`); const h1 = sha(p5.path);
  r = await call('close_without_delivery', { outcome: 'cancelled', reason: 'test' }); check('PS: cancel after Ted changed it by hand: left open, not saved, and said', !r.err && /still open in Photoshop because it was changed outside PhotoBridge/.test(r.t) && (await openHere()).join() === p5.path && sha(p5.path) === h1, r.t);
  await g.act('test: close it', `var d = docById(${p5.docId}); d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`);
  await call('start_editing', { name: 'IMG_7172' }); await call('preview_whole', { long_edge: 600 }); const n = (await openHere()).length;
  r = await call('close_without_delivery', { outcome: 'no_edit', reason: 'test' }); check('PS: no edit needed, in the RAW phase: the opened picture is closed', !r.err && n === 1 && (await openHere()).length === 0, `${n} open before; ${r.t}`);
}

const realAfter = readFileSync(path.join(REAL, 'active.json'), 'utf-8');
check('the real active.json is untouched', realAfter === realBefore, realAfter);
await c.close(); server.closeAllConnections(); server.close();
console.log(`\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
