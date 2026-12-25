// Sets up a Stage D session: a fresh disposable copy of one picture, never the original.
//   Slide:  npx tsx setup.ts <session> --source <ARW> --sidecar <SlideScan sidecar> [--expect-sha <sha256>]
//           (--arw is accepted for --source.) Starts from SlideScan's orientation and crop only.
//   Photo:  npx tsx setup.ts <session> --source <HEIC, HEIF or Nikon NEF> [--expect-sha <sha256>]
//           Starts "as shot": no settings. Its size and orientation are read from the file.
//   Either: [--original <file>] The library original, when --source is a prepared copy of it (Tedography's Edit Queue export,
//           or SlideScan's working ARW). The two must be identical; the original is the one verify re-checks.
//           [--protect <file or folder>]… Existing finished edits to fingerprint; verify re-checks them. Found automatically:
//           files beside the original named after it (IMG_7171-Edit.jpg, …) and, for a slide, those in Slides/Hand Edits.
//           A folder given adds its files named after the picture.
// The reference edit is never copied into the session.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { nefProblem, nefShape } from './nef.ts';
import { sha, type State } from './session.ts';
import { getA, SLIDE_FRAME } from './sidecar.ts';
import { TRIALS } from './store.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { source: { type: 'string' }, arw: { type: 'string' }, sidecar: { type: 'string' }, 'expect-sha': { type: 'string' }, protect: { type: 'string', multiple: true }, original: { type: 'string' } } });
const name = positionals[0], source = values.source ?? values.arw;
const fail = (m: string): never => { console.error(m); process.exit(1); };
if (!name || !/^[\w-]+$/.test(name) || !source) fail('Usage: npx tsx setup.ts <session> --source <file> [--sidecar <SlideScan sidecar>]');
const ext = path.extname(source!).toLowerCase();
const slide = ext === '.arw', nef = ext === '.nef', raw = slide || nef;
if (['.jpg', '.jpeg'].includes(ext)) fail('JPEG files are not supported: Camera Raw ignores PhotoBridge\'s settings file for them, so RAW adjustments and crops would have no effect (found 2026-12-20).');
if (!raw && !['.heic', '.heif'].includes(ext)) fail(`${ext} files are not supported yet (ARW, NEF, HEIC and HEIF are).`);
if (nef) { const p = nefProblem(source!); if (p) fail(p); }
if (slide && !values.sidecar) fail('A slide (ARW) needs SlideScan\'s starting sidecar: --sidecar <file>.');
if (!slide && values.sidecar) fail('A photo starts "as shot", without a sidecar.');
const dir = path.join(TRIALS, name);
if (existsSync(dir)) fail(`${dir} already exists. Sessions are never reused; choose a new name.`);

const EMPTY = '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n  <rdf:Description rdf:about=""\n    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"\n    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"/>\n </rdf:RDF>\n</x:xmpmeta>\n';
let xml = EMPTY, frame = SLIDE_FRAME, orientation0 = 1, hiddenTurns = 0;
if (nef) ({ frame, orientation0, hiddenTurns } = await nefShape(source!).catch((e) => fail((e as Error).message)));
else if (slide) {
  xml = readFileSync(values.sidecar!, 'utf-8');
  const allowed = ['tiff:Orientation', 'crs:HasCrop', 'crs:CropTop', 'crs:CropLeft', 'crs:CropBottom', 'crs:CropRight', 'crs:CropAngle', 'crs:CropConstrainToWarp'];
  const attrs = [...xml.matchAll(/\s([a-zA-Z]+:[A-Za-z0-9]+)="/g)].map((m) => m[1]!).filter((a) => !a.startsWith('xmlns:') && a !== 'rdf:about' && a !== 'x:xmptk');
  const extra = attrs.filter((a) => !allowed.includes(a));
  if (extra.length || /<crs:/.test(xml)) fail(`The sidecar holds more than SlideScan's starting settings (${extra.join(', ') || 'crs elements'}). Refused.`);
  orientation0 = Number(getA(xml, 'tiff:Orientation') ?? 1);
} else {
  // The picture as stored, before orientation: Camera Raw's crop is relative to it.
  const e = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-ImageWidth', '-ImageHeight', '-Orientation', source!], { encoding: 'utf-8' }))[0];
  if (!e.ImageWidth || !e.ImageHeight) fail('Could not read the picture\'s size.');
  frame = { width: e.ImageWidth, height: e.ImageHeight };
  orientation0 = Number(e.Orientation ?? 1);
}

const stem = path.basename(source!, path.extname(source!));
const original = path.resolve(values.original ?? source!);
if (values.original) {
  if (!existsSync(original)) fail(`--original ${values.original}: not found. Stopped.`);
  if (sha(original) !== sha(source!)) fail(`The prepared file ${source} is not identical to the original ${original}. Stopped.`);
}
// Existing finished edits of this picture: named after it or its original (the name, then a non-alphanumeric character or the end).
const stems = [...new Set([stem, path.basename(original, path.extname(original))])];
const named = (f: string) => { const b = path.basename(f); return !b.startsWith('.') && stems.some((st) => b.toLowerCase().startsWith(st.toLowerCase()) && !/[A-Za-z0-9]/.test(b.charAt(st.length))); };
const filesIn = (d: string, depth: number): string[] => { if (!existsSync(d)) return [];
  return readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name.startsWith('.') ? [] : e.isDirectory() ? (depth > 0 ? filesIn(path.join(d, e.name), depth - 1) : []) : e.isFile() && named(e.name) ? [path.join(d, e.name)] : []); };
const found = new Set([...filesIn(path.dirname(path.resolve(source!)), 0), ...filesIn(path.dirname(original), 0)]);
const slides = path.resolve(source!).match(/^(.*\/Slides)\//)?.[1];
if (slide && slides) for (const f of filesIn(path.join(slides, 'Hand Edits'), 3)) found.add(f);
for (const p of values.protect ?? []) { if (!existsSync(p)) fail(`--protect ${p}: not found. Stopped.`);
  if (statSync(p).isDirectory()) for (const f of filesIn(p, 0)) found.add(f); else found.add(path.resolve(p)); }
found.delete(path.resolve(source!)); found.delete(original);
const protect = [...found].sort().map((f) => ({ path: f, sha: sha(f), size: statSync(f).size }));
mkdirSync(path.join(dir, 'work'), { recursive: true }); mkdirSync(path.join(dir, 'before'), { recursive: true });
const copy = path.join(dir, 'work', `${stem}${ext.toUpperCase()}`), xmp = path.join(dir, 'work', `${stem}.xmp`);
copyFileSync(source!, copy); chmodSync(copy, 0o444);
const s0 = sha(source!), s1 = sha(copy);
if (s0 !== s1 || (values['expect-sha'] && values['expect-sha'] !== s1)) fail('The copy does not match its source. Stopped.');
writeFileSync(xmp, xml);
const state: State = {
  name, stem, dir, arw: copy, xmp, startArwSha: s1, sourceSha: s0, protect, prepared: values.original ? path.resolve(source!) : undefined, slideScanXml: xml, phase: 'raw',
  kind: slide ? 'slide' : 'photo', raw, frame, orientation0, ...(nef ? { hiddenTurns, frameUnconfirmed: true } : {}), source: original,
  revisions: [{ n: 0, label: slide ? "SlideScan's starting settings (orientation and crop only)" : 'As shot (no settings)', xml, at: new Date().toISOString() }], rev: 0, lastSidecarSha: sha(xmp), acrSha: null,
  render: null, effective: {}, ps: null, archivedPsds: [], dustmagic: null, counters: { previews: 0, exports: 0 }
};
writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 1));
writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: name }));
console.log(`Session ${name}: ${stem} (${slide ? 'slide' : nef ? 'NEF photo' : 'photo'}), ${frame.width} × ${frame.height} as stored, orientation ${orientation0}${hiddenTurns ? `, turned ${hiddenTurns * 90}° clockwise by Nikon's software` : ''}${slide ? `, crop angle ${getA(xml, 'crs:CropAngle')}` : ''}. Copy read-only, SHA-256 ${s1.slice(0, 12)}…\nExisting finished edits fingerprinted: ${protect.length ? protect.map((p) => path.basename(p.path)).join(', ') : 'none found'}.\nActive session is now ${name}.`);
