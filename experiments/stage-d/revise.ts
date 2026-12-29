// Revising a delivered photo (Ted's request, 28 Dec 2026). A revision is a session of its own: start.ts makes it from the untouched
// library original with every usual check, then the delivered version's settings and a COPY of its master PSD are put into it. The
// delivered files and the earlier session are only read. It is delivered like any other picture, as the next free version (_v2…).
// A photo delivered without a Photoshop phase has no master PSD: its revision starts in the RAW phase with the delivered settings.
// Slides are not covered: their settings are delivered into SlideScan's working sidecar, which start.ts then no longer accepts.
import { chmodSync, copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { roots, waitingReturns } from './delivery.ts';
import { REMOVED } from './generative.ts';
import { Problem, Session, sha, type State } from './session.ts';
import { knownSessions, startSession, type Known, type Waiting } from './sitting.ts';
import { TRIALS } from './store.ts';
import type { Start } from './version.ts';

const NOTHING = 'Nothing was started.';
interface Rec { framing?: NonNullable<State['revision']>['framing']; generatedContent?: Array<{ layer: string; alternative: number; approvedBy: string }> }

/** What the revision is made from, read and checked before anything is created. */
function delivered(from: Known) {
  const d = from.s.delivered!, file = (role: string) => d.files.find((f) => f.role === role), xmp = file('Camera Raw settings'), psd = file('master PSD'), jpg = file('finished JPEG');
  const read = (f: string, what: string) => { try { return readFileSync(f, 'utf-8'); } catch { throw new Problem(`The delivered ${what} (${f}) could not be read (is the drive connected?). ${NOTHING}`); } };
  if (!xmp || !jpg) throw new Problem(`The delivery of ${from.name} lists no ${xmp ? 'JPEG' : 'Camera Raw settings'}, so it cannot be revised. ${NOTHING}`);
  const xml = read(xmp.path, 'Camera Raw settings');
  if (sha(xmp.path) !== xmp.sha) throw new Problem(`The delivered Camera Raw settings (${xmp.path}) have changed since the delivery. ${NOTHING} Tell Ted (Claude Code needs to look at this).`);
  let rec: Rec; try { rec = JSON.parse(read(d.record, 'record')) as Rec; } catch (e) { if (e instanceof Problem) throw e; throw new Problem(`The delivery record (${d.record}) is damaged. ${NOTHING}`); }
  if (psd && !existsSync(psd.path)) throw new Problem(`The master PSD ${psd.path} was not found (is the drive connected?). ${NOTHING}`);
  return { d, xml, rec, jpg, psd: psd ? { path: psd.path, sha: sha(psd.path), asDelivered: false } : null, deliveredPsdSha: psd?.sha };
}

/** Makes the revision's session and opens its copy of the master PSD in Photoshop. Returns what to tell ChatGPT. */
export async function startRevision(item: Waiting, name: string, from: Known): Promise<string> {
  const v = delivered(from), dir = path.join(TRIALS, name), activeFile = path.join(TRIALS, 'active.json'), active = existsSync(activeFile) ? readFileSync(activeFile, 'utf-8') : null;
  const same = knownSessions().filter((k) => k.s.delivered && k.s.source === from.s.source); // every version of this photo so far
  const jpgs = same.flatMap((k) => k.s.delivered!.files.filter((f) => f.role === 'finished JPEG')), earlier = [...new Set(jpgs.map((f) => path.basename(f.path)))];
  const vf = from.s.startedFrom?.kind === 'version' ? from.s.startedFrom : null; // that edit began from a finished JPEG: so does its revision
  await startSession(item, name, true, vf ? { kind: 'version', sha: vf.sha } : undefined);
  const file = path.join(dir, 'state.json');
  try {
    const s = JSON.parse(readFileSync(file, 'utf-8')) as State, p = from.s, at = new Date().toISOString();
    writeFileSync(s.xmp, v.xml);
    const acr = (arw: string) => arw.replace(/\.[^./]+$/, '.acr'), theirs = acr(p.arw), ours = acr(s.arw); // pixels of Camera Raw's AI masks, if it had any
    if (existsSync(theirs)) copyFileSync(theirs, ours);
    Object.assign(s, { revisions: [{ n: 0, label: `As delivered ${p.delivered!.at.slice(0, 10)} (code ${p.delivered!.code})`, xml: v.xml, at }], rev: 0, lastSidecarSha: sha(s.xmp), acrSha: existsSync(ours) ? sha(ours) : null,
      frame: p.frame ?? s.frame, hiddenTurns: p.hiddenTurns, frameUnconfirmed: p.frameUnconfirmed, effective: p.effective } satisfies Partial<State>);
    delete s.libraryJpeg; // it would be shown as the picture to match, but Ted already has the delivered one
    // Ted may import, trash or replace earlier versions while the revision is edited: that must not look like damage.
    s.protect = (s.protect ?? []).filter((f) => !jpgs.some((j) => j.sha === f.sha || path.basename(j.path) === path.basename(f.path)));
    let psd: string | null = null;
    if (v.psd) {
      psd = path.join(dir, 'work', `${s.stem}-PhotoBridge.psd`);
      copyFileSync(v.psd.path, psd); chmodSync(psd, 0o644);
      if (sha(psd) !== v.psd.sha) throw new Problem('The copy of the master PSD does not match it.');
      s.phase = 'photoshop';
      s.ps = { docId: -1, path: psd, state: '', fromRev: 0, startState: '', savedSha: v.psd.sha };
      s.setAside = { at, reason: 'the revision has not been opened in Photoshop yet' }; // until resume() has opened it
      s.removals = (v.rec.generatedContent ?? []).map((g) => { const m = /^code (\S+), (.*)$/.exec(g.approvedBy);
        return { name: g.layer.startsWith(REMOVED) ? g.layer.slice(REMOVED.length) : g.layer, layer: g.layer, alternative: g.alternative, of: 0, keptAt: m?.[2] ?? '', code: m?.[1] ?? '', endState: '', base: { state: '', index: 0 } }; }); // endState '': undo can't reach them
    }
    s.revision = { of: from.name, deliveredAt: p.delivered!.at, code: p.delivered!.code, psd, framing: v.rec.framing ?? null, earlier };
    writeFileSync(file, JSON.stringify(s, null, 1));
  } catch (e) { // half made: it would look like a new edit from the original
    rmSync(dir, { recursive: true, force: true });
    if (active === null) rmSync(activeFile, { force: true }); else writeFileSync(activeFile, active);
    throw new Problem(`The revision could not be prepared: ${(e as Error).message.replace(/\.$/, '')}. ${NOTHING}`);
  }
  if (v.psd) try { await new Session(file).resume(); }
  catch (e) { (e as Error).message += ` The revision (session ${name}) is prepared but not open: call start_editing for it again once this is solved.`; throw e; }
  const nef = !!from.s.target && from.s.target.kind === 'photo' && !!from.s.target.replaces, waiting = nef ? waitingReturns(path.basename(item.file, path.extname(item.file))) : earlier.filter((n) => existsSync(path.join(roots().returned, n)));
  return [`Revising ${item.name}: this starts from the version delivered ${v.d.at} (code ${v.d.code}), not from the unedited original. The delivered files are kept as they are.`,
    v.psd ? 'A copy of its master PSD is open in Photoshop, with its layers and masks, so go straight on with Photoshop edits. Camera Raw settings and crop are already in it: changing them means return_to_raw, which leaves the Photoshop work behind. Undo cannot go back past the delivered version.'
      : 'It was delivered without a Photoshop phase, so it starts in the RAW phase with the delivered settings; start_photoshop_editing works as usual.',
    ...(v.psd && v.psd.sha !== v.deliveredPsdSha ? ['The master PSD has changed since PhotoBridge delivered it, most likely because Ted worked on it himself. This revision starts from it as it is NOW: check the preview with him.'] : []),
    ...(waiting.length ? [`TELL TED: ${waiting.join(', ')} is still waiting in Exported TIFFs, not imported. ${nef ? 'He must use Import Edited Files for it before this revision can be delivered, because Tedography could otherwise import the two in the wrong order.' : 'If he imports it, the library gets both versions. If he wants only the revision, he can move that file to the Trash himself.'}`] : []),
    'Change only what Ted asked for.'].join('\n');
}

/** Starts a NEF photo from the untouched original again, or from a finished version PhotoBridge has no master for. */
export async function startChosen(item: Waiting, name: string, start: Start): Promise<string> {
  const out = await startSession(item, name, false, start), waiting = waitingReturns(path.basename(item.file, path.extname(item.file)));
  return [out, start.kind === 'version'
    ? `Ted chose this version of ${item.name} in Tedography's Display History. It is a FINISHED JPEG, not the NEF: its earlier adjustments and crop are part of it, blown highlights and blocked shadows hold no more detail, so correct gently. "The start" and "the original" in comparisons and framing reports mean this version. The NEF and the version are kept as they are.`
    : `This starts from the untouched RAW file of ${item.name}, without any earlier edit. Every earlier version is kept.`,
    'The result is delivered as a new version of the same photo.',
    ...(waiting.length ? [`TELL TED: ${waiting.join(', ')} is still waiting in Exported TIFFs, not imported. He must use Import Edited Files for it before this edit can be delivered, because Tedography could otherwise import the two in the wrong order.`] : [])].join('\n');
}
