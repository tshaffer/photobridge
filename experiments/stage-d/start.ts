// Pilot step 3: starts a PhotoBridge session from the files Tedography prepared, so the result can be delivered back.
//   Slide:  npx tsx start.ts <session> slide "<Slides/Hand Edits/<batch>/work/<slide>.ARW>"
//           (after Prepare RAW for Lightroom in Tedography). The master scan in Slides/Scans/<batch>/ must be identical.
//   Photo:  npx tsx start.ts <session> photo "<Edit/Active Edits/<name>__tdg<code>.HEIC, .NEF, .JPG or .TIF>"
//           (after Export in Tedography's Edit Queue). The original is the one library file in Media with the name the Edit
//           Queue's manifest records and identical content or, if Lightroom has written into the export, the same picture
//           (original.ts); none or several is refused.
//           [original | version:<start of its SHA-256>] NEF only: again from the untouched NEF, or from one of the photo's finished versions,
//           which Tedography keeps beside the NEF in .tedography-display as <NEF name>__<12 hex of its SHA-256>.jpg.
// Either way the session edits a disposable copy; setup.ts fingerprints the original and the existing finished edits.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { roots } from './delivery.ts';
import { displayOf, earlierNames, isVersionCopy } from './version.ts';
import { trashedCopy } from './nef.ts';
import { originalsOf } from './original.ts';
import { findReference } from './reference.ts';
import { sha, type State } from './session.ts';
import { TRIALS } from './store.ts';

const [name, kind, file, from] = process.argv.slice(2);
const fail = (m: string): never => { console.error(`Not started: ${m}`); process.exit(1); };
if (!name || !file || (kind !== 'slide' && kind !== 'photo')) fail('usage: npx tsx start.ts <session> slide|photo <prepared file>');
const R = roots(), prepared = path.resolve(file!);
if (!existsSync(prepared)) fail(`${prepared} not found (is the drive connected?)`);
const stem = path.basename(prepared, path.extname(prepared));
const inside = (f: string, d: string) => path.relative(d, f) !== '' && !path.relative(d, f).startsWith('..') && !path.isAbsolute(path.relative(d, f));
const findCase = (dir: string, base: string) => existsSync(dir) ? readdirSync(dir).filter((n) => n.toLowerCase() === base.toLowerCase()).map((n) => path.join(dir, n)) : [];
let args: string[], target: State['target'], libraryJpeg: string | null = null, version: string | null = null, earlier: string[] | null = null;

if (kind === 'slide') {
  const work = path.dirname(prepared), batchDir = path.dirname(work), batch = path.basename(batchDir);
  if (path.basename(work) !== 'work' || path.dirname(batchDir) !== R.handEdits || path.extname(prepared).toLowerCase() !== '.arw')
    fail(`a slide starts from its working ARW, ${path.join(R.handEdits, '<batch>', 'work', '<slide>.ARW')}; got ${prepared}`);
  const xmp = findCase(work, `${stem}.xmp`)[0] ?? fail(`no sidecar ${stem}.xmp beside the working ARW: use Prepare RAW for Lightroom in Tedography first`);
  const master = findCase(path.join(R.scans, batch), `${stem}.ARW`);
  if (master.length !== 1) fail(`expected one master scan ${stem}.ARW in ${path.join(R.scans, batch)}; found ${master.length}`);
  args = ['--source', prepared, '--sidecar', xmp, '--original', master[0]!, '--protect', batchDir];
  target = { kind: 'slide', batchDir, workXmp: xmp, workXmpSha: sha(xmp) };
} else {
  if (path.dirname(prepared) !== R.activeEdits) fail(`a photo starts from its Edit Queue export in ${R.activeEdits}; got ${prepared}`);
  const manifest = JSON.parse(readFileSync(R.manifest, 'utf-8')) as { entries: Array<{ sourceAssetId: string; originalFilename: string; exportedFilename?: string }> };
  const entry = manifest.entries.filter((e) => (e.exportedFilename ?? e.originalFilename).toLowerCase() === path.basename(prepared).toLowerCase());
  if (entry.length !== 1) fail(`the Edit Queue's manifest has ${entry.length} entries for ${path.basename(prepared)}; expected one`);
  const named = execFileSync('/usr/bin/find', [R.media, '-type', 'f', '-iname', entry[0]!.originalFilename], { encoding: 'utf-8', maxBuffer: 1 << 26 }).split('\n').filter((f) => f && !trashedCopy(f, R.media));
  const { files: same, rewritten } = originalsOf(prepared, named.filter((f) => !f.split(path.sep).some((part) => part.startsWith('.'))), R.media);
  if (same.length !== 1) fail(`expected one library original named ${entry[0]!.originalFilename} holding the export's picture in ${R.media}; found ${same.length} (of ${named.length} with that name)`);
  if (inside(same[0]!, R.activeEdits)) fail('the original cannot be inside Active Edits');
  const nef = /\.nef$/i.test(prepared), wanted = /^version:([0-9a-f]{8,64})$/.exec(from ?? '')?.[1];
  if (from && (!nef || (!wanted && from !== 'original'))) fail('only a photo with a Nikon RAW file can be started from a chosen version');
  if (from) earlier = earlierNames(same[0]!);
  if (wanted) try { version = displayOf(same[0]!, wanted); } catch (e) { fail((e as Error).message); }
  if (nef && !version && !earlier?.length) try { libraryJpeg = findReference(same[0]!); } catch { /* only a help for ChatGPT: the edit can go on without it */ }
  args = ['--source', prepared, '--original', same[0]!, ...(from ? [] : ['--protect', R.returned]), ...(version ? ['--version', version] : []), ...(rewritten ? ['--rewritten'] : [])];
  target = { kind: 'photo', working: stem, preparedName: path.basename(prepared), assetId: entry[0]!.sourceAssetId, ...(/\.nef$/i.test(prepared) ? { replaces: true } : {}) };
}

try { execFileSync('npx', ['tsx', path.join(import.meta.dirname, 'setup.ts'), name!, ...args], { stdio: 'inherit' }); } catch { fail('setup refused (its reason is above). Nothing was started.'); }
const stateFile = path.join(TRIALS, name!, 'state.json'), st: State = JSON.parse(readFileSync(stateFile, 'utf-8'));
st.target = target;
if (libraryJpeg) st.libraryJpeg = libraryJpeg;
if (version && st.startedFrom) { st.startedFrom.earlier = earlier ?? []; st.protect = [...(st.protect ?? []), { path: version, sha: sha(version), size: statSync(version).size }]; }
else if (from) st.startedFrom = { kind: 'original', earlier: earlier ?? [] };
// Ted may work on his own copies of versions in Active Edits meanwhile (Edit This Version in Tedography).
st.protect = (st.protect ?? []).filter((p) => !(path.dirname(p.path) === R.activeEdits && isVersionCopy(p.path)));
// The slide's working sidecar is replaced at delivery (decision S2) if unchanged, so it is checked there rather than as a protected file.
if (target!.kind === 'slide') st.protect = (st.protect ?? []).filter((p) => p.path !== (target as { workXmp: string }).workXmp);
writeFileSync(stateFile, JSON.stringify(st, null, 1));
console.log(`Delivery target: ${target!.kind === 'slide' ? target.batchDir : `${R.returned} (master in ${path.join(R.masters, 'Digital Photos', stem)})`}.`);
