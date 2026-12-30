// Production workflow, changes A, C and F (agreed 2026-12-21): what is waiting in Tedography, the sessions PhotoBridge already
// has, starting a session by name, checking an import, and the timing of a whole picture. Read-only, apart from start.ts
// (run as before) and PhotoBridge's own records. Tedography and SlideScan files are only read.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { names, roots, tedRoot } from './delivery.ts';
import { flatProblem, isFlat } from './flat.ts';
import { nefProblem, trashedCopy } from './nef.ts';
import { originalsOf } from './original.ts';
import { Problem, sha, type State } from './session.ts';
import { record, rows, TRIALS } from './store.ts';
import { chosenStart, isVersionCopy, type Start } from './version.ts';

const hidden = (n: string) => n.startsWith('.');
const local = (iso: string | number) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const birth = (f: string) => { const s = statSync(f); return (s.birthtimeMs > 0 ? s.birthtime : s.mtime).toISOString(); };
/** When a file arrived where it is: created there (a copy), or moved there (a rename keeps the creation time but not the change time). */
const arrived = (f: string) => { const s = statSync(f); return new Date(Math.max(s.birthtimeMs > 0 ? s.birthtimeMs : s.mtimeMs, s.ctimeMs)).toISOString(); };

// ---- PhotoBridge's sessions ----------------------------------------------------------------------------------
export type SessionState = 'delivered' | 'closed' | 'interrupted delivery' | 'set aside' | 'unfinished';
export interface Known { name: string; file: string; s: State; state: SessionState }
const stateOf = (s: State): SessionState => s.delivering ? 'interrupted delivery' : s.delivered ? 'delivered' : s.closed ? 'closed' : s.setAside ? 'set aside' : 'unfinished';
/** Sessions started from files Tedography prepared (start.ts or start_editing). Experiments and trials without a target are left out. */
export function knownSessions(): Known[] {
  if (!existsSync(TRIALS)) return [];
  return readdirSync(TRIALS).flatMap((name) => {
    const file = path.join(TRIALS, name, 'state.json');
    if (!existsSync(file)) return [];
    try { const s = JSON.parse(readFileSync(file, 'utf-8')) as State; return s.target ? [{ name, file, s, state: stateOf(s) }] : []; } catch { return []; }
  });
}
export const activeName = (): string | null => { const f = path.join(TRIALS, 'active.json'); try { return JSON.parse(readFileSync(f, 'utf-8')).session ?? null; } catch { return null; } };

// ---- What is waiting in Tedography (change A) -----------------------------------------------------------------
export interface Waiting {
  kind: 'photo' | 'slide'; name: string; file: string; preparedAt: string; note: string;
  /** e.g. the batch for a slide, the exported name for a photo */ where: string;
  supported: boolean; why?: string; sessions: Known[];
  /** Lightroom has written into the exported copy: the session starts from the untouched original (original.ts) */ rewritten?: boolean;
  /** photos: the library original's file name, as the Edit Queue recorded it */ original?: string;
  /** Other files beside it named after it, such as Ted's own work in progress (IMG_4118-Edit-1.psd, IMG_4612.acr) */ beside: string[];
}
/** Files in dir named after stem (the name, then a non-alphanumeric character), other than the item itself. */
const namedAfter = (dir: string, stem: string, self: string) => readdirSync(dir).filter((n) => !hidden(n) && n !== self && n.toLowerCase().startsWith(stem.toLowerCase()) && !/[A-Za-z0-9]/.test(n.charAt(stem.length)));
const SLIDESCAN_ONLY = ['tiff:Orientation', 'crs:HasCrop', 'crs:CropTop', 'crs:CropLeft', 'crs:CropBottom', 'crs:CropRight', 'crs:CropAngle', 'crs:CropConstrainToWarp'];
/** A working sidecar still exactly as SlideScan prepared it (setup.ts's own rule): orientation and crop only. */
function untouchedSidecar(xmp: string): boolean {
  const xml = readFileSync(xmp, 'utf-8');
  const attrs = [...xml.matchAll(/\s([a-zA-Z]+:[A-Za-z0-9]+)="/g)].map((m) => m[1]!).filter((a) => !a.startsWith('xmlns:') && a !== 'rdf:about' && a !== 'x:xmptk');
  return !/<crs:/.test(xml) && attrs.every((a) => SLIDESCAN_ONLY.includes(a));
}
interface Entry { sourceAssetId: string; originalFilename: string; originalBasename?: string; note?: string; exportedFilename?: string; exportedAt?: string }
/** Whether want (lower case) names this picture: its own name, the exported file's, or a slide's with its batch ("t005/dsc03187"). */
const isNamed = (w: { name: string; file: string }, want: string) => [w.name, path.basename(w.file, path.extname(w.file)), `${path.basename(path.dirname(path.dirname(w.file)))}/${w.name}`].some((n) => n.toLowerCase() === want);
/** Edit Queue exports still in Active Edits, and slides prepared in Hand Edits/<batch>/work whose sidecar is untouched, each with
 *  the PhotoBridge sessions made from that same file (same path and content). want: only the pictures with that name (isNamed), each
 *  with every check; the others are not looked at, because checking 100 of them takes over 10 s. */
export function waitingItems(known = knownSessions(), want?: string): Waiting[] {
  const R = roots(), out: Waiting[] = [];
  const same = (file: string) => { let h: string | null = null; return known.filter((k) => k.s.prepared === file && (h ??= sha(file)) === (k.s.preparedSha ?? k.s.sourceSha ?? k.s.startArwSha)); };
  if (existsSync(R.manifest) && existsSync(R.activeEdits)) {
    const entries = ((JSON.parse(readFileSync(R.manifest, 'utf-8')).entries ?? []) as Entry[]);
    const files = new Map(readdirSync(R.activeEdits).filter((n) => !hidden(n)).map((n) => [n.toLowerCase(), n]));
    const byName = new Map<string, Entry[]>();
    for (const e of entries) { const n = (e.exportedFilename ?? e.originalFilename).toLowerCase(); if (files.has(n)) byName.set(n, [...(byName.get(n) ?? []), e]); }
    for (const [n, es] of byName) {
      const file = path.join(R.activeEdits, files.get(n)!), e = es.at(-1)!, ext = path.extname(file).toLowerCase(), name = e.originalBasename ?? path.basename(e.originalFilename, path.extname(e.originalFilename));
      if (want !== undefined && !isNamed({ name, file }, want)) continue;
      const flat = isFlat(file), bad = ext === '.nef' ? nefProblem(file) : flat ? flatProblem(file) : null, supported = (flat || ['.heic', '.heif', '.nef'].includes(ext)) && es.length === 1 && !bad;
      out.push({ kind: 'photo', name, file, preparedAt: e.exportedAt ?? birth(file), note: e.note ?? '',
        original: e.originalFilename, where: path.basename(file), beside: namedAfter(R.activeEdits, e.originalBasename ?? path.basename(file, ext), path.basename(file)).filter((x) => !isVersionCopy(x)), supported, why: supported ? undefined : es.length > 1 ? `the Edit Queue lists it ${es.length} times` : bad ? bad.replace(/\.$/, '') : `${ext.slice(1).toUpperCase()} files are not supported yet`, sessions: supported ? same(file) : [] });
    }
  }
  // start.ts's own rule, checked in advance so that list_waiting doesn't offer a photo that can't start: exactly one file in Media
  // with the original's name and the export's exact content or, if Lightroom has written into the export, its picture (original.ts).
  const toCheck = out.filter((w) => w.kind === 'photo' && w.supported && w.original && !w.sessions.some((k) => k.state !== 'closed'));
  if (toCheck.length) {
    const found = existsSync(R.media) ? execFileSync('/usr/bin/find', [R.media, '-type', 'f', '(', ...toCheck.flatMap((w, i) => [...(i ? ['-o'] : []), '-iname', w.original!]), ')'], { encoding: 'utf-8', maxBuffer: 1 << 26 })
      .split('\n').filter((f) => f && !f.slice(R.media.length).split('/').some((x) => x.startsWith('.')) && !trashedCopy(f, R.media)) : [];
    for (const w of toCheck) {
      const named = found.filter((f) => path.basename(f).toLowerCase() === w.original!.toLowerCase()), { files: same, rewritten } = originalsOf(w.file, named, R.media);
      if (same.length === 1) {
        // Lightroom may have written into the copy after a session was made from it, even a delivered one: that session still counts.
        if (rewritten) { w.rewritten = true; const h = sha(same[0]!); w.sessions = known.filter((k) => k.s.prepared === w.file && (k.s.sourceSha ?? k.s.startArwSha) === h); }
        continue;
      }
      w.supported = false;
      w.why = same.length ? `${same.length} ${rewritten ? 'files with the same picture and name' : 'identical copies of the original'} in the library (${same.map((f) => path.relative(R.media, f)).sort().join('; ')}); PhotoBridge needs exactly one, so Ted would remove or move the extra copy in Tedography first`
        : `no original with the same picture in the library (${named.length ? `${named.length} file${named.length > 1 ? 's' : ''} named ${w.original}, none with this picture` : `no file named ${w.original}`}): it may have been changed or moved since it was exported; Export never replaces a working copy that is already there, so Ted would first move ${path.basename(w.file)} out of Active Edits, then export it again from the Edit Queue`;
    }
  }
  if (existsSync(R.handEdits)) for (const batch of readdirSync(R.handEdits).filter((n) => !hidden(n))) {
    const work = path.join(R.handEdits, batch, 'work'); if (!existsSync(work)) continue;
    for (const n of readdirSync(work).filter((x) => !hidden(x) && path.extname(x).toLowerCase() === '.arw')) {
      const file = path.join(work, n), stem = path.basename(n, path.extname(n));
      if (want !== undefined && !isNamed({ name: stem, file }, want)) continue;
      const xmp = readdirSync(work).find((x) => x.toLowerCase() === `${stem.toLowerCase()}.xmp`);
      if (!xmp) continue;
      const sessions = same(file);
      // A slide counts as waiting while its sidecar is as SlideScan left it, or a PhotoBridge session is still working on it.
      if (!untouchedSidecar(path.join(work, xmp)) && !sessions.some((k) => k.state !== 'delivered' && k.state !== 'closed')) continue;
      out.push({ kind: 'slide', name: stem, file, preparedAt: birth(file), note: '', where: `batch ${batch}`, supported: true, sessions, beside: [] });
    }
  }
  return out.sort((a, b) => b.preparedAt.localeCompare(a.preparedAt));
}
/** The latest version PhotoBridge delivered. */
const delivered = (w: Waiting) => w.sessions.filter((k) => k.state === 'delivered').sort((a, b) => b.s.delivered!.at.localeCompare(a.s.delivered!.at))[0];
const open = (w: Waiting) => w.sessions.find((k) => k.state === 'unfinished' || k.state === 'set aside' || k.state === 'interrupted delivery');
/** Another edit of a photo already delivered, not finished yet (revise.ts, version.ts). */
const revising = (w: Waiting) => w.sessions.find((k) => (k.s.revision || k.s.startedFrom) && k.state !== 'delivered' && k.state !== 'closed');

const VERSIONS = ' A name Ted copied from Display History in Tedography, ending in "-original" or "-version-" and eight characters, starts a Nikon photo from exactly that version: pass it to start_editing as it is, although it is not listed here.';
/** list_waiting's answer. */
export function describeWaiting(current: { name: string; stem: string; state: SessionState } | null): string {
  const known = knownSessions(), items = waitingItems(known), lines: string[] = [];
  const ready = items.filter((w) => w.supported && (!delivered(w) || revising(w)));
  const line = (w: Waiting) => { const o = open(w), c = w.sessions.filter((k) => k.state === 'closed').length;
    return `- ${w.name} (${w.kind}, ${w.where}), ${w.kind === 'photo' ? 'exported' : 'prepared'} ${local(w.preparedAt)}${w.note ? `. Ted's note: "${w.note}"` : ''}${w.rewritten ? '. Lightroom has written its settings into the exported copy; PhotoBridge starts from the untouched original, without them' : ''}${w.beside.length ? `. Beside it in Active Edits: ${w.beside.join(', ')} (perhaps Ted's own work in progress: ask him before starting)` : ''}. ${o ? `${o.s.revision ? 'Revision of the delivered version, session' : o.s.startedFrom ? `Started from ${o.s.startedFrom.kind === 'version' ? 'an earlier version Ted chose' : 'the untouched NEF again'}, session` : 'Session'} ${o.name}: ${o.state}${o.s.setAside?.reason ? ` ("${o.s.setAside.reason}")` : ''}, ${o.s.phase === 'raw' ? 'RAW' : 'Photoshop'} phase.` : 'Not started.'}${c ? ` (${c} earlier session${c > 1 ? 's' : ''} closed without delivery.)` : ''}`; };
  lines.push(ready.length ? `Waiting in Tedography, newest first:\n${ready.map(line).join('\n')}` : 'Nothing is waiting: no Edit Queue export or prepared slide without a PhotoBridge delivery.');
  // Sessions whose prepared file has gone (Tedography tidied it away) but which are not finished.
  const shown = new Set(ready.flatMap((w) => w.sessions.map((k) => k.name)));
  const orphans = known.filter((k) => (k.state === 'unfinished' || k.state === 'set aside' || k.state === 'interrupted delivery') && !shown.has(k.name));
  if (orphans.length) lines.push(`Unfinished sessions whose Tedography file is no longer waiting:\n${orphans.map((k) => `- ${k.name} (${k.s.stem}): ${k.state}`).join('\n')}`);
  const done = items.filter((w) => w.supported && delivered(w) && !revising(w)).length, unsupported = items.filter((w) => !w.supported);
  if (done) lines.push(`Not shown: ${done} already delivered by PhotoBridge. When Ted asks to change a delivered photo, call start_editing with "revise" before its name, e.g. "revise IMG_1234" (photos only; revising a slide is not supported yet).${VERSIONS}`);
  if (unsupported.length) lines.push(`Can't be started:\n${unsupported.map((w) => `- ${w.where}${w.note ? ` (Ted's note: "${w.note}")` : ''}: ${w.why}.`).join('\n')}`);
  lines.push(current ? `Current session: ${current.name} (${current.stem}), ${current.state}.` : 'No current session.');
  lines.push('Start or resume one only when Ted names it or clearly indicates it; if unsure which he means, ask him. Everything Ted puts in the Edit Queue is listed here, including photos he may not edit for months. So if he asks for "everything" that is waiting, first tell him how many there are and ask whether he means all of them.');
  return lines.join('\n');
}

/** start_editing's choice: the one waiting item (or unfinished session) the name means. Refuses, listing them, if several match.
 *  "revise IMG_1234" means the delivered version of a photo. It is part of the name, not a parameter of its own, because ChatGPT
 *  often keeps a connector's old parameters. */
export function resolve(asked: string): { item: Waiting | null; resume: Known | null; revise?: Known; start?: Start } {
  const again = /^\s*revise\s+(?=\S)/i, revise = again.test(asked), name = asked.replace(again, '');
  let want = name.trim().toLowerCase().replace(/\.(heic|heif|arw|nef|jpe?g|tiff?)$/, '');
  const known = knownSessions();
  // A session's own full name (a batch knows it) means only that session: no need to check everything that is waiting, which takes over 10 s with 100 exports.
  const exact = revise ? undefined : known.find((k) => k.name.toLowerCase() === want && k.state !== 'delivered' && k.state !== 'closed');
  if (exact) return { item: null, resume: exact };
  const named = () => waitingItems(known, want);
  let matches = named(), start: Start | undefined;
  const chosen = matches.length ? null : chosenStart(want); // a picture really named so comes first
  if (chosen) { want = chosen.name; start = chosen.start; matches = named(); }
  const sessions = known.filter((k) => (k.state === 'unfinished' || k.state === 'set aside' || k.state === 'interrupted delivery') && !matches.some((m) => m.sessions.includes(k)) && [k.name, k.s.stem, k.s.stem.replace(/__tdg[0-9a-f]+$/, '')].some((n) => n.toLowerCase() === want));
  const all = matches.length + sessions.length;
  if (!all && known.some((k) => k.state === 'delivered' && k.s.kind === 'photo' && [k.name, k.s.stem, k.s.stem.replace(/__tdg[0-9a-f]+$/, '')].some((n) => n.toLowerCase() === want)))
    throw new Problem(`${name} was delivered by PhotoBridge, but its export is no longer in Active Edits. To revise it, Ted exports it again from the Edit Queue; then call start_editing with "revise ${name.trim()}". Nothing was started.`);
  if (!all) throw new Problem(`Nothing waiting matches "${name}". Call list_waiting to see what Ted has exported or prepared; ask Ted if it is not there (he may need to export it from the Edit Queue, or use Prepare RAW for Lightroom).`);
  if (all > 1) throw new Problem(`"${name}" matches more than one: ${[...matches.map((m) => `${m.name} (${m.kind}, ${m.where})`), ...sessions.map((k) => `session ${k.name}`)].join('; ')}. Ask Ted which he means; for a slide give the batch too ("T005/DSC03187"). Nothing was started.`);
  if (sessions[0] && start) throw new Problem(`${chosen!.name} has an unfinished session (${sessions[0].name}) whose export is no longer in Active Edits. Ted uses Prepare for PhotoBridge in Tedography's Display History again. Nothing was started.`);
  if (sessions[0]) return { item: null, resume: sessions[0] };
  const item = matches[0]!;
  if (!item.supported) throw new Problem(`${item.where} can't be edited with PhotoBridge: ${item.why}. Nothing was started.`);
  if (start) return startFrom(item, start, name);
  const d = delivered(item);
  if (d) {
    const r = revising(item), was = `${item.name} was already delivered by PhotoBridge (session ${d.name}, ${d.s.delivered!.at}, code ${d.s.delivered!.code}).`;
    if (r) return { item, resume: r };
    if (item.kind === 'slide') throw new Problem(`${was} Revising a delivered slide is not supported yet. Nothing was started.`);
    if (!revise) throw new Problem(`${was} Nothing was started. If Ted wants to change the delivered version, call start_editing again with the name "revise ${path.basename(item.file, path.extname(item.file))}": it continues from the delivered master PSD, layers included, and is delivered as a new version.${/\.nef$/i.test(item.file) ? ` To start again from the untouched RAW file instead, use the name "${path.basename(item.file, path.extname(item.file))}-original".` : ''} If he hasn't said so, ask him.`);
    return { item, resume: null, revise: d };
  }
  if (revise && !open(item)) throw new Problem(`PhotoBridge has not delivered ${item.name}, so there is nothing to revise. To edit it from the original, call start_editing with "${item.name}". Nothing was started.`);
  return { item, resume: open(item) ?? null };
}

const madeJpg = (k: Known) => k.s.delivered?.files.find((f) => f.role === 'finished JPEG')?.sha ?? '';
/** A NEF photo from the version Ted chose (version.ts). One unfinished edit per photo: it is resumed if it started there, else Ted decides. */
function startFrom(item: Waiting, start: Start, asked: string): ReturnType<typeof resolve> {
  if (item.kind !== 'photo' || !/\.nef$/i.test(item.file)) throw new Problem(`${item.name} has no Nikon RAW file; only photos that have one can be started from a chosen version. Nothing was started.`);
  const from = start.kind === 'version' ? item.sessions.filter((k) => k.state === 'delivered' && madeJpg(k).startsWith(start.sha)) : [], o = open(item);
  if (o) {
    const f = o.s.startedFrom, there = start.kind === 'version' ? (o.s.revision ? from.some((k) => k.name === o.s.revision!.of) : f?.kind === 'version' && f.sha.startsWith(start.sha)) : !o.s.revision && f?.kind !== 'version';
    if (there) return { item, resume: o };
    throw new Problem(`${item.name} already has an unfinished edit from another starting point (session ${o.name}, ${o.state}). Ask Ted which he wants: finish that one (start_editing with "${path.basename(item.file, path.extname(item.file))}"), or cancel it (open it, then close_without_delivery) and then start "${asked.trim()}". Nothing was started.`);
  }
  return from.length ? { item, resume: null, revise: from.sort((a, b) => b.s.delivered!.at.localeCompare(a.s.delivered!.at))[0]! } : { item, resume: null, start };
}

/** A new session name: the picture's name and the time, never reused. */
export function newSessionName(item: Waiting): string {
  const t = new Date(), p = (n: number) => String(n).padStart(2, '0');
  const base = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'picture';
  return `${base}-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
}
/** Starts a session with start.ts, exactly as Claude Code did in the pilot (every check it makes). Returns its output, or throws with its reason. */
export function startSession(item: Waiting, name: string, revision = false, start?: Start): Promise<string> {
  // An existing PhotoBridge delivery file for this picture, even one made outside these sessions, stops it too (a revision of it excepted).
  const R = roots();
  if (item.kind === 'slide') { const dir = path.dirname(path.dirname(item.file)), taken = readdirSync(dir).filter((n) => n.toLowerCase().startsWith(`${item.name.toLowerCase()}-photobridge`));
    if (taken.length) return Promise.reject(new Problem(`${item.name} already has PhotoBridge files in ${dir} (${taken.join(', ')}). Revising a delivered slide is not supported yet. Nothing was started.`)); }
  else { const w = path.basename(item.file, path.extname(item.file)), first = names.photoJpg(w)(1);
    if (!revision && !start && existsSync(path.join(R.returned, first))) return Promise.reject(new Problem(`${first} is already waiting in ${R.returned} for Import Edited Files. Nothing was started.`)); }
  return new Promise((res, rej) => execFile('npx', ['tsx', path.join(import.meta.dirname, 'start.ts'), name, item.kind, item.file, ...(start ? [start.kind === 'version' ? `version:${start.sha}` : 'original'] : [])], { cwd: import.meta.dirname, timeout: 180000, maxBuffer: 1 << 22 },
    (e, out, err) => e ? rej(new Problem(`${(err || out || (e as Error).message).trim().replace(/^Not started: /m, '').slice(0, 600)} Nothing was started.`)) : res(out.trim())));
}

// ---- Checking the import (change C) ---------------------------------------------------------------------------
export type ImportOutcome = 'not imported yet' | 'verified' | 'failed' | 'ambiguous';
export interface ImportCheck { outcome: ImportOutcome; lines: string[]; importedFile: string | null; importedAt: string | null }
const findNamed = (dir: string, base: string) => new Promise<string[]>((res) => execFile('/usr/bin/find', [dir, '-type', 'f', '-iname', base], { maxBuffer: 1 << 26 },
  (_e, out) => res(out.split('\n').filter((f) => f && !f.slice(dir.length).split('/').some((x) => x.startsWith('.'))))));
/** Tedography imports a photo's approved edit by itself, within a few seconds, once it sees the delivery record. Waits until the JPEG
 *  has left Exported TIFFs, or gives up: Tedography may not be running, and then Ted imports it. Slides are replaced by Ted. */
export async function awaitImport(s: State, ms = Number(process.env.PB_IMPORT_WAIT_MS ?? 45000)): Promise<void> {
  const jpg = s.target?.kind === 'photo' ? s.delivered?.files.find((f) => f.role === 'finished JPEG') : null;
  for (const end = Date.now() + ms; jpg && existsSync(jpg.path) && Date.now() < end;) await new Promise((r) => setTimeout(r, Math.min(500, ms)));
}
/** Finds this delivery's JPEG in Tedography's library and checks it is byte-for-byte the delivered file. Photos: imported by Import
 *  Edited Files into Media (beside the original). Slides: Use Finished Edit as Display → Replace writes
 *  Slides/Library/<batch>/.tedography-display/<slide>__<first 12 hex of its SHA-256>.jpg. Also re-checks the original (for a
 *  slide, both the Scans master and Tedography's Library copy). Looks only at this delivery's own fingerprint. */
export async function checkImport(s: State, originals: string[]): Promise<ImportCheck> {
  if (!s.delivered || !s.target) throw new Problem(`Session ${s.name} has not delivered anything, so there is no import to check.`);
  const jpg = s.delivered.files.find((f) => f.role === 'finished JPEG');
  if (!jpg) throw new Problem('The delivery record has no JPEG.');
  const lines: string[] = [], hash = (f: string) => { try { return sha(f); } catch { return null; } };
  let outcome: ImportOutcome, importedFile: string | null = null;
  const thumb = (h: string) => existsSync(path.join(tedRoot(), 'Derived/thumbnails', `${h}.jpg`));
  if (s.target.kind === 'photo' && s.target.replaces) {
    // A NEF photo: Import stores the JPEG as the photo's display, in the hidden display folder beside the NEF, and adds no second photo.
    const dir = path.join(path.dirname(s.source!), '.tedography-display'), stem = path.basename(s.source!, path.extname(s.source!)), want = path.join(dir, `${stem}__${jpg.sha.slice(0, 12)}.jpg`);
    const all = existsSync(dir) ? readdirSync(dir).filter((n) => !hidden(n) && n.toLowerCase().startsWith(`${stem.toLowerCase()}__`)).map((n) => path.join(dir, n)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs) : [];
    const waiting = existsSync(jpg.path);
    if (existsSync(want) && hash(want) === jpg.sha) {
      importedFile = want; outcome = all[0] === want && !waiting ? 'verified' : 'ambiguous';
      lines.push(`Replaced: Tedography's display ${path.basename(want)} is identical to the delivered JPEG (SHA-256 ${jpg.sha.slice(0, 12)}…).`);
      if (all[0] !== want) lines.push(`But a newer display file exists (${path.basename(all[0]!)}).`);
      if (waiting) lines.push(`But ${jpg.path} is still in Exported TIFFs too: Import normally moves it.`);
    } else if (existsSync(want)) { outcome = 'failed'; lines.push(`FAILED: ${path.basename(want)} has the delivery's name but not its content.`); }
    else if (waiting && hash(jpg.path) === jpg.sha) { outcome = 'not imported yet'; lines.push(`Not imported yet: ${path.basename(jpg.path)} is still waiting in Exported TIFFs, unchanged. Tedography normally imports it by itself. Ask Ted to check that Tedography is running, and to look in its Edit Queue: it says there if something is wrong, and Import Edited Files imports it by hand. Then call check_import again.`); }
    else { outcome = 'ambiguous'; lines.push(`Ambiguous: ${path.basename(jpg.path)} is neither waiting in Exported TIFFs${waiting ? ' unchanged' : ''} nor stored as this photo's display in ${dir}.`); }
  } else if (s.target.kind === 'photo') {
    const base = path.basename(jpg.path), waiting = existsSync(jpg.path), waitingSame = waiting && hash(jpg.path) === jpg.sha;
    const beside = s.source ? path.join(path.dirname(s.source), base) : null;
    let found = beside && existsSync(beside) ? [beside] : await findNamed(roots().media, base);
    const same = found.filter((f) => hash(f) === jpg.sha), other = found.filter((f) => !same.includes(f));
    if (same.length === 1 && !other.length) {
      importedFile = same[0]!; outcome = 'verified';
      lines.push(`Imported: ${importedFile} is identical to the delivered JPEG (SHA-256 ${jpg.sha.slice(0, 12)}…)${beside && importedFile !== beside ? `, though not beside the original (${path.dirname(s.source!)})` : ', beside the original'}.`);
      lines.push(thumb(jpg.sha) ? 'Tedography has made its thumbnail, so it is registered in the library.' : 'Tedography has not made its thumbnail yet (it may still be processing).');
      if (waiting) { outcome = 'ambiguous'; lines.push(`But ${jpg.path} is still in Exported TIFFs too${waitingSame ? ' (identical)' : ' (DIFFERENT content)'}: Import normally moves it.`); }
    } else if (!found.length && waitingSame) { outcome = 'not imported yet'; lines.push(`Not imported yet: ${base} is still waiting in Exported TIFFs, unchanged. Tedography normally imports it by itself. Ask Ted to check that Tedography is running, and to look in its Edit Queue: it says there if something is wrong, and Import Edited Files imports it by hand. Then call check_import again.`); }
    else if (other.length && !same.length) { outcome = 'failed'; lines.push(`FAILED: ${other.join(', ')} ${other.length > 1 ? 'have' : 'has'} the delivery's name but not its content (SHA-256 ${other.map((f) => (hash(f) ?? 'unreadable').slice(0, 12)).join(', ')}…, delivered ${jpg.sha.slice(0, 12)}…).`); }
    else if (found.length > 1) { outcome = 'ambiguous'; lines.push(`Ambiguous: ${found.length} files named ${base} in Media (${found.join(', ')}); ${same.length} identical to the delivery.`); }
    else { outcome = 'ambiguous'; lines.push(`Ambiguous: ${base} is neither in Exported TIFFs${waiting ? ' unchanged' : ''} nor in Media under that name.${thumb(jpg.sha) ? ' Tedography does have a thumbnail of exactly this content, so it was imported, perhaps under another name.' : ''}`); }
  } else {
    const t = s.target, batch = path.basename(t.batchDir), stem = s.stem, disp = path.join(roots().scans, '..', 'Library', batch, '.tedography-display');
    const want = path.join(disp, `${stem}__${jpg.sha.slice(0, 12)}.jpg`);
    const all = existsSync(disp) ? readdirSync(disp).filter((n) => !n.startsWith('._') && n.toLowerCase().startsWith(`${stem.toLowerCase()}__`) && /\.jpe?g$/i.test(n)).map((n) => path.join(disp, n)) : [];
    const newest = all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
    if (existsSync(want) && hash(want) === jpg.sha) {
      importedFile = want; outcome = newest === want ? 'verified' : 'ambiguous';
      lines.push(`Replaced: Tedography's display ${path.basename(want)} is identical to the delivered JPEG (SHA-256 ${jpg.sha.slice(0, 12)}…).`);
      if (newest !== want) lines.push(`But a newer display file exists (${path.basename(newest!)}): Ted may have replaced it again or restored another version.`);
    } else if (existsSync(want)) { outcome = 'failed'; lines.push(`FAILED: ${path.basename(want)} has the delivery's name but not its content.`); }
    else { outcome = 'not imported yet'; lines.push(`Not replaced yet: no display file of this JPEG in ${disp}. In Tedography, select ${stem} and use Use Finished Edit as Display… → Replace.`); }
    const lib = path.join(roots().scans, '..', 'Library', batch, `${stem}.ARW`), orig = s.sourceSha ?? s.startArwSha;
    const lh = existsSync(lib) ? hash(lib) : null;
    lines.push(lh === orig ? `Tedography's Library copy (${lib}): unchanged, identical to the original.` : `PROBLEM: Tedography's Library copy ${lib} ${lh ? 'differs from the original' : 'was not found'}.`);
    if (lh !== orig && outcome === 'verified') outcome = 'failed';
  }
  lines.push(...originals);
  if (originals.some((l) => /PROBLEM/.test(l)) && outcome === 'verified') outcome = 'failed';
  return { outcome, lines, importedFile, importedAt: importedFile ? arrived(importedFile) : null };
}

// ---- Timing of a whole picture (change F) ---------------------------------------------------------------------
/** From Tedography's export or preparation to the import check, from PhotoBridge's own records. */
export function pictureTiming(s: State, importedAt: string | null): { text: string; row: Record<string, unknown> } {
  // Picking and starting the picture are not editing: the editing calls begin after start_editing.
  const calls = rows('calls.jsonl').filter((r) => r.session === s.name && !['start_editing', 'list_waiting', 'check_import', 'start_batch', 'batch_next'].includes(r.tool)), del = rows('deliveries.jsonl').filter((r) => r.session === s.name);
  const ev = rows('sessions.jsonl').filter((r) => r.session === s.name);
  const T = (x?: string | null) => (x ? Date.parse(x) : NaN), min = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? (b - a) / 60000 : NaN);
  const prepared0 = T(s.preparedAt), started = T(ev.find((e) => e.event === 'started')?.at) || T(s.revisions[0]?.at);
  // An export made long before (Ted exported it weeks ago) says nothing about this sitting: time the picture from when Ted asked for it.
  const asked = T(rows('calls.jsonl').filter((r) => r.tool === 'list_waiting' && T(r.at) <= started && started - T(r.at) < 15 * 60000).at(-1)?.at) || started;
  const old = Number.isFinite(prepared0) && started - prepared0 > 2 * 3600000, prepared = old ? asked : prepared0;
  const first = calls[0] ? T(calls[0].at) - calls[0].ms : NaN, code = T(del.filter((d) => d.event === 'code issued' || d.event === 'code shown').at(-1)?.at), done = T(s.delivered?.at), imported = T(importedAt);
  // ChatGPT and tools: from the first call to delivery, leaving out Ted's turns (after waiting_for_ted) and any pause over 90 s.
  let work = 0, ted = 0, aside = 0; const asides = ev.filter((e) => e.event === 'set aside').map((e) => T(e.at));
  for (let i = 0; i < calls.length; i++) { const c = calls[i]!; work += c.ms; const n = calls[i + 1]; if (!n) break;
    const gap = T(n.at) - n.ms - T(c.at); if (asides.some((x) => x >= T(c.at) - 1000 && x <= T(n.at))) aside += gap; else if (c.tool === 'waiting_for_ted' || gap > 90000) ted += gap; else work += gap; }
  const f = (m: number) => (Number.isFinite(m) ? `${m.toFixed(1)} min` : '—');
  const row = { exported_earlier: old, prepared_to_start: min(prepared, started), start_to_first_call: Math.max(0, min(started, first)), chatgpt_and_tools: work / 60000, ted_review_and_waits: ted / 60000, set_aside: aside / 60000,
    code_to_delivered: min(code, done), delivered_to_imported: min(done, imported), whole: min(prepared, Number.isFinite(imported) ? imported : done), calls: calls.length };
  const text = `Timing: ${old ? `${s.kind === 'slide' ? 'prepared' : 'exported'} earlier (${local(prepared0)}), so timed from when Ted asked for it; asked → session started ${f(row.prepared_to_start)}` : `${s.kind === 'slide' ? 'prepared' : 'exported'} → session started ${f(row.prepared_to_start)}`}; → ChatGPT's first call ${f(row.start_to_first_call)}; ChatGPT + tools ${f(row.chatgpt_and_tools)} (${calls.length} calls); Ted's reviews and other waits ${f(row.ted_review_and_waits)};${aside ? ` set aside ${f(row.set_aside)};` : ''} approval code → delivered ${f(row.code_to_delivered)}; delivered → ${s.kind === 'slide' ? 'replaced' : 'imported'} ${f(row.delivered_to_imported)}. Whole picture: ${f(row.whole)}.`;
  return { text, row };
}
export { record, local };
