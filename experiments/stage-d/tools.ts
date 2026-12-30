// Stage D's experimental MCP tools: photographic operations on one disposable slide copy. No general scripting,
// shell or file access. Every Photoshop change goes through the delayed-command safeguard (guard.ts).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import sharp from 'sharp';
import { closeReview, openInPreview } from './preview-review.ts';
import { z } from 'zod';
import { Blocked, Busy, MAX_IMAGE, Problem, Refused, Session, type MaskInfo, type Removal } from './session.ts';
import { SLIDERS } from './sidecar.ts';
import { FOR_TED } from './handedit.ts';
import { MARGIN } from './generative.ts';
import { against, describeAgainst, referenceImage } from './reference.ts';
import { record, rows, TRIALS } from './store.ts';
import { awayOn, describeBatch, importOutcome, importVerified, linkToBatch, loadBatch, nextFor, outcome, saveBatch, stayAwake, unfinishedIn, type Batch, type Entry } from './batch.ts';
import { startChosen, startRevision } from './revise.ts';
import type { Start } from './version.ts';
import { describeNotes, notesFor, recentNotes } from './notes.ts';
import { describeSelfCheck, selfCheck } from './selfcheck.ts';
import { tidy } from './tidy.ts';
import { awaitImport, checkImport, describeWaiting, knownSessions, newSessionName, pictureTiming, resolve, startSession, type Known, type Waiting } from './sitting.ts';

type Content = Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>;
const reads = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const edits = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
/** Sends part of the picture to Adobe's servers. */
const cloud = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
/** What may run while Photoshop is generating a removal. */
const WHILE_GENERATING = new Set(['remove_object', 'session_status', 'waiting_for_ted', 'log_manual_operation']);
/** What may run while Camera Raw's window is open for Ted. */
const WHILE_TED_ADJUSTS = new Set(['adjust_in_camera_raw', 'session_status', 'waiting_for_ted', 'log_manual_operation']);
const pct = z.number().min(0).max(100);
const region = z.object({ x: pct.describe('left edge, % of image width'), y: pct.describe('top edge, % of image height'), w: z.number().min(0.5).max(100).describe('width, %'), h: z.number().min(0.5).max(100).describe('height, %') });
const ellipse = z.object({ x: pct.describe('centre, % of width from the left'), y: pct.describe('centre, % of height from the top'), w: z.number().min(0.5).max(100).describe('width, % of image width'), h: z.number().min(0.5).max(100).describe('height, % of image height') });
const sliderShape = Object.fromEntries(Object.entries(SLIDERS).map(([k, s]) => [k, z.number().min(s.min).max(s.max).optional().describe(`${s.min} to ${s.max}${s.what ? ` ${s.what}` : ''}`)]));

/** Two previews that nobody could tell apart: rendering the same settings twice may round a few pixels differently. */
async function sameLook(a: Buffer, b: Buffer): Promise<boolean> {
  const px = (f: Buffer) => sharp(f).resize(600, 600, { fit: 'fill' }).removeAlpha().raw().toBuffer(), [A, B] = [await px(a), await px(b)];
  let sum = 0, most = 0; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i]! - B[i]!); sum += d; if (d > most) most = d; }
  return sum / A.length < 0.05 && most <= 6;
}
let session: Session | null = null;
const S = () => (session ??= Session.active());
/** The current session, or null if none is set up yet (list_waiting and start_editing work without one). */
const current = (): Session | null => { try { return S(); } catch { return null; } };
/** Change B: the service changes session in place; active.json follows, so a restart comes back to the same session. */
function switchTo(s: Session) { session = s; writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: s.s.name })); }
/** What a set-aside session still allows before it is resumed. */
const WHILE_SET_ASIDE = new Set(['session_status', 'set_aside_session', 'close_without_delivery', 'waiting_for_ted', 'log_manual_operation']);
/** What works while the PSD of a finished picture is still closed in Photoshop (Session.resume, showOnly), or says itself that it can't be done now. Anything else opens it first. */
const WITHOUT_DOCUMENT = new Set([...WHILE_SET_ASIDE, 'deliver', 'compare_before_after', 'return_to_raw', 'raw_set_settings', 'raw_reset_adjustments', 'raw_geometry', 'raw_get_settings', 'adjust_in_camera_raw', 'start_photoshop_editing', 'dustmagic_finish']);
/** deliver waits less long for the import than check_import, because it goes on to open the next picture and ChatGPT waits for all of it. */
const IMPORT_WAIT_IN_DELIVER = 20000;
let switching = false;
/** Not while ChatGPT works on a batch picture without Ted: each needs him at the Mac or in the chat. */
const NEEDS_TED = new Set(['adjust_in_camera_raw', 'dustmagic_start', 'remove_object', 'deliver', 'close_without_delivery', 'waiting_for_ted']);
const away = (s: Session) => awayOn(s.s.name);
/** Sessions whose comparison windows are open in Preview, and whether they are still loading. PhotoBridge closes them itself as soon as
 *  a step shows that Ted has decided (his wish, 23 Dec 2026); only if it can't does ChatGPT tell him that he can close them. */
const comparing = new Map<string, Promise<unknown>>();
const DECIDED = new Set(['start_photoshop_editing', 'dustmagic_start', 'close_without_delivery']);
/** An approval code is outstanding and nothing was edited since it was issued. */
const codeCurrent = (s: Session) => !!s.s.pending && !s.s.pending.held && s.s.pending.rev === s.s.rev && s.s.pending.psState === (s.s.ps?.state ?? null);
const decided = (tool: string, args: any, s: Session) => DECIDED.has(tool) || (tool === 'deliver' && codeCurrent(s) && String(args.approval_code).trim().toUpperCase() === s.s.pending!.code); // a wrong code decides nothing: Ted still needs the pictures
const decidedAfter = (tool: string, args: any) => tool === 'remove_object' && (args.step === 'keep' || args.step === 'discard'); // only once it has worked: a wrong code decides nothing
/** Closes this session's own comparison windows. Also finds windows opened before a service restart. */
async function closeComparison(s: Session): Promise<Content> {
  const known = comparing.get(s.s.name); comparing.delete(s.s.name); await known;
  const c = await closeReview(s.p('review'));
  if (c.closed) return [{ type: 'text', text: `PhotoBridge has closed its ${c.closed} comparison window${c.closed > 1 ? 's' : ''} in Preview. Ted has nothing to close.` }];
  return c.problem && known ? [{ type: 'text', text: CLOSE_NOW }] : [];
}
const CLOSE_NOW = 'TELL TED in your next reply: "You can close the comparison images in Preview now." (Option-Command-W closes all Preview windows at once, including any that are not PhotoBridge\'s.)';

let jpegCache: { file: string; image: Buffer } | null = null;

/** The finished picture gets ONE approval (Ted's wish, 23 Dec 2026): files prepared and checked first, then comparison and code together. */
const ONE_APPROVAL = 'If this is the FINISHED picture, do not ask Ted to approve it yet: call request_delivery now. It prepares the files, opens this comparison for him and gives the approval code, so that he approves once.';
/** A slide's review in the RAW phase is about color and crop, before DustMagic: no delivery follows from it. */
const maybeFinal = (s: Session) => !!s.s.target && !s.s.delivered && !s.s.closed && (s.s.phase === 'photoshop' || s.s.kind === 'photo');

export function makeServer(): McpServer {
  const server = new McpServer({ name: 'photobridge-stage-d', version: '0.1.0' }, {
    instructions: 'PhotoBridge Stage D (experimental). Starting: list_waiting shows what Ted has exported from Tedography\'s Edit Queue or prepared for a slide, and sessions set aside; call it freely. Call start_editing only for a picture Ted names or clearly indicates ("IMG_1234", "the photo I just exported", "the next one in the queue"); if it is ambiguous, ask him. Several pictures at once ("edit these as a batch"): start_batch with the names. If Ted asks for everything that is waiting, first tell him how many pictures that is and ask whether he means all of them. Then follow what batch_next says until it tells you to stop (with Ted, complete each picture before the next; for a batch photo, deliver also checks the import and opens the next picture, so call neither check_import nor batch_next after it unless it says so); when Ted comes back ("what is ready?", "I am back"), call batch_next with ted_is_here true. To change a photo that was already delivered, when Ted asks for it, call start_editing with "revise" before its name ("revise IMG_1234"): it continues from the delivered master PSD and is delivered as a new version. A name ending in "-original" or "-version-" and eight characters (Ted copies it from Tedography\'s Display History) means one version of a Nikon photo: pass it to start_editing unchanged, even if list_waiting doesn\'t show it. One picture is edited at a time: if the current one is unfinished, start_editing refuses, and you offer Ted three choices: finish it, set it aside (set_aside_session) or cancel it (close_without_delivery). After delivering a photo that is not in a batch, call check_import in the same turn: Tedography imports it by itself. After delivering a slide, call it when Ted says he has replaced the display. Report its outcome in one line. It includes a self-check of the delivered files, the record, the master PSD against the JPEG and (for a slide) the earlier display: tell Ted in full anything it lists as PROBLEM or To look into, and never call the delivery verified then. Claude Code may also check a delivered picture independently and leaves any findings as notes, shown by list_waiting, session_status and check_import: pass on to Ted any you have not mentioned yet. PhotoBridge edits ONE disposable copy of a picture: a scanned slide (ARW) or a digital photo (HEIC, Nikon NEF, JPEG or TIFF, opened through Camera Raw). A NEF is a RAW file from an older Nikon: use temperature (kelvin), and raw_set_settings also has lens_correction (try it for wide or architectural pictures; it says so if Camera Raw has no profile for the lens). Its importing replaces the photo\'s display in Tedography, and the earlier one stays available there. A JPEG or TIFF is a finished picture, edited through a HEIC copy: use warmth, not temperature; a JPEG has little room for recovering blown highlights or deep shadows, so keep changes moderate and check smooth areas such as sky for banding and noise. Digital photos do not need DustMagic unless Ted asks. Work in two phases: RAW (Camera Raw settings and geometry, re-rendered from the source file) and then, after start_photoshop_editing, Photoshop (masks, local adjustments, spot removal, DustMagic). If Ted wants to set the angle, crop or other Camera Raw settings himself, call adjust_in_camera_raw (before start_photoshop_editing); do not pause for this unless he asks. remove_object removes a person or a large object with Adobe\'s Generative Fill: it is the only tool that sends picture data to Adobe\'s servers, so it needs Ted\'s approval, in his own words, before each upload and again before the result is kept; never supply a code he has not given. Masks: select_area (subject, background, sky), select_objects (individual people or things, one box each), make_mask (ellipses, skin tones), gradient_mask, combine_masks, range_mask (brightness or color, for cast shadows), polygon_mask (traced), refine_mask; check each with show_mask before adjusting through it. For a hard cast shadow: select the garment or person, range_mask within it, then match_area towards a sunlit part of the same material; soften shadows rather than erase them. Coordinates are percentages of the current image as shown in the latest preview (x from the left, y from the top). Editing principle: make corrections as locally as possible when the rest of the photograph already looks good. Judge first whether the whole picture needs a global change at all; if only some areas do, leave the global settings alone and adjust those areas through masks. Ted approves the finished picture ONCE: when you consider it finished, call request_delivery without asking him first; it prepares and checks the files, opens the final before and after in Preview and gives the approval code, and you show him the result and the code in one message. A slide\'s color and crop are still reviewed separately, before DustMagic (compare_before_after with open_in_preview). PhotoBridge closes its comparison images in Preview by itself once Ted has decided; ask him to close them only if a tool result says so. Only one change runs at a time. If a tool says editing is blocked, call session_status and wait; do not retry an edit blindly. For the time measurements, call waiting_for_ted as your last tool call whenever you hand over to Ted (an approval, DustMagic, a manual edit or a question).'
  });

  /** Wraps every tool: one Photoshop operation at a time, timing and size records, plain-language errors. */
  const tool = <A extends z.ZodRawShape>(name: string, description: string, shape: A, annotations: object, fn: (a: z.infer<z.ZodObject<A>>, s: Session) => Promise<Content>) =>
    server.registerTool(name, { description, inputSchema: z.object(shape), annotations }, async (args: any) => {
      const t = performance.now(); let s: Session;
      try { s = S(); } catch (e) { return { content: [{ type: 'text' as const, text: `${(e as Error).message} Call list_waiting, then start_editing for the picture Ted names.` }], isError: true }; }
      if (s.s.setAside && !WHILE_SET_ASIDE.has(name)) return { content: [{ type: 'text' as const, text: `Not done: the current session (${s.s.stem}) is set aside. Resume it with start_editing, or start the picture Ted names.` }], isError: true };
      if (s.s.tidied && !WHILE_SET_ASIDE.has(name)) return { content: [{ type: 'text' as const, text: `Not done: ${s.s.stem} is finished. It was delivered and checked in Tedography, and its working files have been cleared. Start the picture Ted names with start_editing.` }], isError: true };
      if (NEEDS_TED.has(name) && away(s)) return { content: [{ type: 'text' as const, text: `Not done: ${name} needs Ted, and ${s.s.stem} is being edited without him. Finish what you can and call batch_next (put what Ted should decide in note). If Ted is here after all and wants this picture now, call start_editing for it first.` }], isError: true };
      if (switching) return { content: [{ type: 'text' as const, text: 'Blocked: PhotoBridge is changing the current picture. Try again when start_editing has answered.' }], isError: true };
      if (s.generating && !WHILE_GENERATING.has(name)) return { content: [{ type: 'text' as const, text: 'Blocked: Photoshop is generating a removal. Call remove_object with step "result" first. Nothing was changed.' }], isError: true };
      if (s.s.hand && !WHILE_TED_ADJUSTS.has(name)) return { content: [{ type: 'text' as const, text: 'Blocked: Camera Raw is open for Ted. When he says he is finished, call adjust_in_camera_raw with step "finished" first. Nothing was changed.' }], isError: true };
      try {
        const closing = decided(name, args, s) ? closeComparison(s) : null; // at once, while the step itself runs
        let content: Content; try { content = await s.exclusive(name, async () => {
          const opened = s.s.ps?.parked && !WITHOUT_DOCUMENT.has(name) ? await s.openParked() : '', out = await fn(args, s);
          return opened ? [{ type: 'text' as const, text: opened }, ...out] : out; }); } finally { await closing; }
        content.push(...(closing ? await closing : decidedAfter(name, args) ? await closeComparison(s) : []));
        const bytes = content.reduce((n, c) => n + (c.type === 'image' ? c.data.length : c.text.length), 0);
        record('calls.jsonl', { session: s.s.name, tool: name, args, ok: true, ms: Math.round(performance.now() - t), bytes, images: content.filter((c) => c.type === 'image').length });
        if (name === 'deliver') content.push(...await afterDelivery(s, args.go_on !== false)); // recorded by itself, as the steps it stands for
        return { content };
      } catch (e) {
        const kind = e instanceof Blocked ? 'blocked' : e instanceof Busy ? 'busy' : e instanceof Refused ? 'refused' : e instanceof Problem ? 'problem' : 'error';
        const text = `${kind === 'error' ? 'Error' : kind === 'busy' ? 'Photoshop is busy' : kind === 'blocked' ? 'Blocked' : 'Not done'}: ${(e as Error).message}`;
        record('calls.jsonl', { session: s.s.name, tool: name, args, ok: false, kind, error: (e as Error).message.slice(0, 300), ms: Math.round(performance.now() - t) });
        return { content: [{ type: 'text' as const, text }], isError: true };
      }
    });

  /** Tools for the whole sitting: they work with or without a current session. Recorded under the session current afterwards. */
  const sittingTool = <A extends z.ZodRawShape>(name: string, description: string, shape: A, annotations: object, fn: (a: z.infer<z.ZodObject<A>>, cur: Session | null) => Promise<Content>) =>
    server.registerTool(name, { description, inputSchema: z.object(shape), annotations }, async (args: any) => {
      const t = performance.now(), before = current();
      try {
        const content = await fn(args, before);
        record('calls.jsonl', { session: current()?.s.name ?? null, tool: name, args, ok: true, ms: Math.round(performance.now() - t), bytes: content.reduce((n, c) => n + (c.type === 'text' ? c.text.length : 0), 0), images: 0, ...(before && current() !== before ? { from: before.s.name } : {}) });
        return { content };
      } catch (e) {
        const kind = e instanceof Blocked ? 'blocked' : e instanceof Busy ? 'busy' : e instanceof Refused ? 'refused' : e instanceof Problem ? 'problem' : 'error';
        record('calls.jsonl', { session: before?.s.name ?? null, tool: name, args, ok: false, kind, error: (e as Error).message.slice(0, 300), ms: Math.round(performance.now() - t) });
        return { content: [{ type: 'text' as const, text: `${kind === 'error' ? 'Error' : kind === 'busy' ? 'Photoshop is busy' : kind === 'blocked' ? 'Blocked' : 'Not done'}: ${(e as Error).message}` }], isError: true };
      }
    });
  const stateName = (x: Session) => x.s.delivering ? 'interrupted delivery' as const : x.s.delivered ? 'delivered' as const : x.s.closed ? 'closed' as const : x.s.setAside ? 'set aside' as const : 'unfinished' as const;

  /** The name that means only this picture: with the batch folder for a slide, with Tedography's code for a photo. */
  const fullName = (it: Waiting) => it.kind === 'slide' ? `${path.basename(path.dirname(path.dirname(it.file)))}/${it.name}` : path.basename(it.file, path.extname(it.file));
  /** Starts or resumes a picture and makes it current. */
  const open = async (item: Waiting | null, resume: Known | null, cur: Session | null, revise?: Known, start?: Start, showOnly = false): Promise<string> => {
    if (resume) { const s = new Session(resume.file), text = await s.resume(showOnly); switchTo(s); return `${text}
Current session: ${s.s.name}.`; }
    const it = item!, note = (revise || start) && it.sessions.some((k) => k.state === 'delivered' && k.s.note === it.note) ? '' : it.note; // a note already dealt with in an earlier edit
    const name = newSessionName(it), out = revise ? await startRevision(it, name, revise) : start ? await startChosen(it, name, start) : await startSession(it, name);
    const s = new Session(path.join(TRIALS, name, 'state.json')); s.s.preparedAt = revise || start ? new Date().toISOString() : it.preparedAt; s.s.note = note; s.save(); switchTo(s); if (!revise && !start) linkToBatch(fullName(it), name);
    record('sessions.jsonl', { session: name, event: 'started', kind: it.kind, picture: it.name, prepared: it.file, preparedAt: s.s.preparedAt, from: cur?.s.name ?? null, ...(revise ? { revisionOf: revise.name } : {}), ...(start ? { startedFrom: start } : {}) });
    return `Started session ${name}: ${it.name} (${it.kind}${it.kind === 'slide' ? `, ${it.where}` : ''}).${note ? ` Ted's note in the Edit Queue: "${note}".` : ''}
${out.split('\n').filter((l) => !/^Active session is now/.test(l)).join('\n')}
Start by looking at the whole picture (preview_whole).`;
  };
  /** Ted named a picture himself: whatever the batch was working on, he is here now. */
  const offBatch = () => { const b = loadBatch(); if (b?.working) { b.working = null; saveBatch(b); } };

  // ---- The sitting: what is waiting, starting and switching, checking the import (changes A, B, C, F) ----
  sittingTool('list_waiting', 'What is waiting in Tedography for editing: photos Ted exported from the Edit Queue (with his note), slides he prepared with Prepare RAW for Lightroom, and PhotoBridge sessions that are set aside or unfinished. Also says which session is current. Changes nothing; call it freely.', {}, reads,
    async (_a, cur) => { const n = recentNotes(24); return [{ type: 'text', text: `${describeWaiting(cur ? { name: cur.s.name, stem: cur.s.stem, state: stateName(cur) } : null)}${batchLine()}${n.length ? `\nNotes from Claude Code (last 24 hours; tell Ted about any you haven't mentioned yet):\n${describeNotes(n)}` : ''}` }]; });
  sittingTool('start_editing', 'Start editing the picture Ted names (as list_waiting shows it, e.g. "IMG_1234", or "T005/DSC03187" for a slide), or resume its session if it was set aside or left unfinished. ONLY for a picture Ted named or clearly indicated; if unsure, ask him. Makes every check of the pilot: the export or prepared slide is identical to exactly one library original, which stays read-only and is re-checked before delivery; existing edits are fingerprinted; a photo PhotoBridge already delivered is changed only on Ted\'s request, with "revise" before its name ("revise IMG_1234"): that continues from the delivered master PSD. A name ending in "-original" or "-version-" and eight characters, which Ted copies from Tedography\'s Display History, starts a Nikon photo from exactly that version: pass it unchanged. Refused while the current session is unfinished: then offer Ted three choices, finish it, set it aside (set_aside_session) or cancel it (close_without_delivery). Never possible after an interrupted delivery.',
    { name: z.string().min(2).max(120).describe('the picture as Ted names it or as list_waiting shows it') }, edits, async (a, cur) => {
      if (switching) throw new Blocked('PhotoBridge is already changing the current picture.');
      const { item, resume, revise, start } = resolve(a.name);
      if (cur && resume?.name === cur.s.name) {
        offBatch();
        if (!cur.s.setAside) return [{ type: 'text', text: `${cur.s.stem} is already the current session (${cur.s.name}); carry on editing it.` }, ...(await showLibraryJpeg(cur))];
        return [{ type: 'text', text: await cur.exclusive('start_editing', () => cur.resume()) }, ...(await showLibraryJpeg(cur))];
      }
      if (cur?.s.delivering) throw new Problem(`The current session (${cur.s.stem}) has an interrupted delivery, which must be resolved first (Claude Code checks what was written). Nothing was started; tell Ted exactly this.`);
      if (cur?.unfinished) throw new Problem(`The current picture, ${cur.s.stem} (session ${cur.s.name}, ${cur.s.phase === 'raw' ? 'RAW' : 'Photoshop'} phase${cur.s.pending && !cur.s.pending.held ? `, approval code ${cur.s.pending.code} outstanding` : ''}), is not finished. Ask Ted which he wants: finish it first; set it aside to finish later (set_aside_session: the work is kept${cur.s.pending ? ', the approval code is cancelled' : ''}); or cancel it (close_without_delivery, outcome cancelled: nothing is delivered). Then call start_editing again. Nothing was started.`);
      if (resume?.state === 'interrupted delivery') throw new Problem(`Session ${resume.name} has an interrupted delivery, which must be resolved first (Claude Code checks what was written). Nothing was started.`);
      offBatch();
      switching = true;
      try {
        const go = () => open(item, resume, cur, revise, start);
        const text = cur ? await cur.exclusive('start_editing', go) : await go();
        return [{ type: 'text', text }, ...(await showLibraryJpeg(S()))];
      } finally { switching = false; }
    });
  const batchLine = () => { const b = loadBatch(); return b && unfinishedIn(b).length ? `\n${describeBatch(b)}\nIf Ted is here for the batch, call batch_next with ted_is_here true; to go on without him, ted_is_here false.` : ''; };
  // ---- Batches (Ted's request, 25 Dec 2026) ----
  const TEDO = (e: Entry) => e.kind === 'slide' ? 'in Tedography, select the slide, Use Finished Edit as Display… → Replace' : 'Tedography imports it by itself';
  const COMPLETE = 'COMPLETE THIS PICTURE BEFORE THE NEXT ONE; do not call batch_next in between.';
  /** From an approval code to the next picture. */
  const lastSteps = (e: Entry) => e.kind === 'photo' ? 'When he approves, call deliver, and nothing else: it delivers the photo, waits until Tedography has imported it, checks the import and, only if that is verified, opens the next picture for him. Don\'t call check_import or batch_next then, unless it says so.' : `When he approves, call deliver, then tell him: ${TEDO(e)}, and tell you when it is done. Then call check_import and tell him the outcome. Only when it is verified, call batch_next with current "done", ted_is_here true.`;
  const AFTER_DUSTMAGIC = 'make the remaining corrections in Photoshop (masks, local adjustments, noise in the sky) and check them, then call request_delivery: it opens the finished picture in Preview and gives its approval code';
  const PUT_OFF = 'If he wants changes at any point, make them and show him again. If he puts this picture off, call batch_next with current "later": it is kept as it is, and offered again when he asks.';
  /** The batch picture Ted is working on with ChatGPT now, if s is it. */
  const withTed = (s: Session): Entry | null => { const b = loadBatch(), w = b?.working; const e = w && !w.away && !w.first ? b!.pictures.find((x) => x.name === w.name) : null; return e?.session === s.s.name ? e : null; };
  /** Hands out the next picture, or says that there is none. Pictures that can't be opened are noted as problems and passed over. */
  const handOut = async (b: Batch, tedIsHere: boolean, first = false): Promise<Content> => {
    const passed: string[] = [];
    for (let e = nextFor(b, tedIsHere); e; e = nextFor(b, tedIsHere)) {
      let text: string; const step = e.stage as Exclude<Entry['stage'], 'problem'>;
      try {
        const { item, resume } = resolve(e.session ?? e.name), cur = current();
        if (resume?.state === 'interrupted delivery') throw new Problem('It has an interrupted delivery, which Claude Code must check.');
        text = cur && resume?.name === cur.s.name && !cur.s.setAside ? `${cur.s.stem} is still open.` : cur && resume?.name === cur.s.name ? await cur.exclusive('batch_next', () => cur.resume(tedIsHere)) : cur ? await cur.exclusive('batch_next', () => open(item, resume, cur, undefined, undefined, tedIsHere)) : await open(item, resume, cur, undefined, undefined, tedIsHere);
      } catch (x) {
        if (!(x instanceof Problem)) throw x; // Photoshop busy or blocked: the picture itself is fine
        e.stage = 'problem'; e.note = (x as Error).message.slice(0, 300); saveBatch(b); passed.push(`${e.name}: ${e.note}`);
        record('batch.jsonl', { event: 'problem', name: e.name, why: e.note }); continue;
      }
      const s = S(); e.session = s.s.name; b.working = { name: e.name, step, away: !tedIsHere && !first, ...(first ? { first: true } : {}), at: new Date().toISOString() }; saveBatch(b);
      record('batch.jsonl', { event: 'handed out', name: e.name, session: e.session, step, away: !tedIsHere });
      stayAwake(!tedIsHere);
      const head = `${passed.length ? `Passed over, tell Ted: ${passed.join('; ')}\n` : ''}NEXT: ${e.name} (${e.kind}). ${text}${e.note ? `\nYour note from earlier: ${e.note}` : ''}`;
      const taste = b.guidance.length ? `\nWhat Ted said about the color of this batch (follow it where it fits this picture): ${b.guidance.map((g) => `"${g}"`).join('; ')}.` : '';
      if (step === 'color') return [{ type: 'text', text: first
        ? `${head}\nTHE FIRST SLIDE IS A COLOR CHECK, while Ted is still here: set its color, tone and crop, then show him (compare_before_after with open_in_preview true, then waiting_for_ted). When he is happy, call batch_next with current "done", ted_is_here false, and guidance: what he said about the color that also applies to the other slides, in his words. Don't start Photoshop editing.`
        : `${head}${taste}\nWITHOUT TED: set its color, tone and crop only (RAW phase). Ask him nothing and open nothing in Preview. Then call batch_next with current "done", ted_is_here false. If you can't do it, current "problem" and say why in note.` }];
      if (step === 'finish') return [{ type: 'text', text: `${head}${taste}\nWITHOUT TED: edit the whole photo: color and tone if needed, then ${AFTER_DUSTMAGIC.replace('it opens the finished picture in Preview and gives its approval code', 'it prepares the files without asking Ted')}. Ask him nothing. Then call batch_next with current "done", ted_is_here false. If something needs his decision, such as removing an object, leave it and say so in note.` }, ...(await showLibraryJpeg(s))];
      if (step === 'review' && !s.s.pending) {
        const dm = s.s.phase === 'photoshop' && rows('dustmagic.jsonl').some((r) => r.session === s.s.name && r.event === 'returned' && r.saved);
        const rest = `When he has finished in DustMagic, call dustmagic_finish, then ${AFTER_DUSTMAGIC}. ${lastSteps(e)} ${PUT_OFF}`;
        if (s.s.phase === 'photoshop') return [{ type: 'text', text: `${head}${taste}\nWITH TED. ${COMPLETE} Its color is approved and it is in the Photoshop phase. ${dm ? `DustMagic is done: ${AFTER_DUSTMAGIC}. ${lastSteps(e)} ${PUT_OFF}` : `DustMagic has not been done: call dustmagic_start (interactive), then waiting_for_ted, unless Ted has said that he doesn't want it for this slide. ${rest}`}` }];
        if (e.colorApproved) return [{ type: 'text', text: `${head}${taste}\nWITH TED. ${COMPLETE} Ted approved its color already, so skip that review: call start_photoshop_editing and dustmagic_start now, tell him DustMagic is opening with ${e.name}, then waiting_for_ted. ${rest}` }];
        const shown = await s.exclusive('batch_next', () => compare(s, { before: 'start', long_edge: 1000, open_in_preview: true }));
        return [{ type: 'text', text: head }, ...shown, { type: 'text', text: `WITH TED. ${COMPLETE} First show him the color and crop (the comparison is open in Preview) and call waiting_for_ted. When he approves, call start_photoshop_editing and dustmagic_start (interactive), then waiting_for_ted. If he doesn't want DustMagic for this slide, go on without it. ${rest}` }];
      }
      const shown = await s.exclusive('batch_next', () => compare(s, { before: beforeFor(s), long_edge: 1200, open_in_preview: true }));
      if (!s.s.pending) throw new Problem(`${e.name} is not prepared for approval any more: call request_delivery.`);
      const code = s.showHeldCode();
      return [{ type: 'text', text: head }, ...shown, { type: 'text', text: `${code}\nWITH TED. ${COMPLETE} ${lastSteps(e)} If he wants changes, make them and call request_delivery. ${PUT_OFF}` }];
    }
    b.working = null; saveBatch(b); stayAwake(false); record('batch.jsonl', { event: 'nothing more', away: !tedIsHere });
    const forTed = unfinishedIn(b).filter((e) => e.stage === 'review' || e.stage === 'final'), forMe = unfinishedIn(b).length - forTed.length, unchecked = b.pictures.filter((e) => outcome(e) === 'delivered' && !importVerified(e.session!)), AFTER = unchecked.length ? ` Delivered but not checked in Tedography: ${unchecked.map((e) => `${e.name} (${TEDO(e)}; then check_import for session ${e.session})`).join('; ')}.` : '';
    return [{ type: 'text', text: `${passed.length ? `Passed over, tell Ted: ${passed.join('; ')}\n` : ''}${describeBatch(b)}\n${tedIsHere
      ? forMe ? `Ted has nothing more to review for now. Tell him he can go: you will prepare ${forMe} picture${forMe > 1 ? 's' : ''} without him. Then, in the same turn, call batch_next with current "none", ted_is_here false.`
        : forTed.length ? `Only pictures Ted put off are left (${forTed.map((x) => x.name).join(', ')}). Tell him; when he wants them, call batch_next with current "none", ted_is_here true.${AFTER}`
        : `The batch is finished.${AFTER} Tell him about every PROBLEM; he can name such a picture to work on it by itself.`
      : forTed.length ? 'STOP HERE. Tell Ted that the pictures are ready for his review, with any notes and any PROBLEM. He then completes them one at a time with you. When he is ready, call batch_next with current "none", ted_is_here true.' : 'STOP HERE. Nothing is ready for Ted. Tell him about every PROBLEM.'}` }];
  };
  const refuseUnfinished = (cur: Session | null) => { if (cur?.unfinished || cur?.s.delivering) throw new Problem(`The current picture, ${cur.s.stem} (session ${cur.s.name}), is ${cur.s.delivering ? 'in an interrupted delivery, which must be resolved first' : 'not finished. Ask Ted whether to finish it first, set it aside (set_aside_session) or cancel it (close_without_delivery)'}. Nothing was started.`); };
  sittingTool('start_batch', 'Edit several pictures as a batch, when Ted asks for that and names them or clearly means a group ("the five slides I just prepared"); if he says everything that is waiting, tell him how many that is and ask first. You do most of the work while he is away, one picture after another: slides get color and crop, photos are edited completely. Then he comes back and completes the pictures with you one at a time: for a slide, color review, DustMagic, your last corrections, final approval, delivery and the check in Tedography, before the next slide is opened. The first slide\'s color is shown to him before you start the others. Starts the first picture and says what to do. Approves and delivers nothing.',
    { pictures: z.array(z.string().min(2).max(120)).min(2).max(20).describe('as list_waiting shows them, in Ted\'s order; for slides with the same number, "T005/DSC03187"'),
      show_first_color: z.boolean().default(true).describe('false only if Ted says he does not want to see the first slide\'s color before you do the others'),
      guidance: z.string().max(400).optional().describe('anything Ted said about how these pictures should look, in his words'),
      replace: z.boolean().default(false).describe('true, only if Ted agrees, to give up an unfinished earlier batch; its pictures stay set aside') }, edits, async (a, cur) => {
      if (switching) throw new Blocked('PhotoBridge is changing the current picture.');
      refuseUnfinished(cur);
      const old = loadBatch();
      if (old && unfinishedIn(old).length && !a.replace) throw new Problem(`An earlier batch is not finished:\n${describeBatch(old)}\nAsk Ted whether to finish it first (batch_next) or give it up (start_batch with replace true; its pictures stay set aside). Nothing was started.`);
      const pictures: Entry[] = [], no: string[] = [];
      for (const n of a.pictures) {
        try {
          const { item, resume, revise, start } = resolve(n);
          if (revise || start) throw new Problem('a new edit of an earlier version is started by itself, with start_editing, not in a batch');
          const name = item?.name ?? resume!.s.stem, kind = item?.kind ?? resume!.s.kind ?? 'slide', session = resume?.name ?? null, full = item ? fullName(item) : resume!.name;
          if (resume?.state === 'interrupted delivery') throw new Problem('it has an interrupted delivery');
          if (pictures.some((p) => p.name === full)) continue;
          pictures.push({ name: full, kind, session, stage: kind === 'photo' ? 'finish' : resume?.s.phase === 'photoshop' ? 'review' : 'color' });
        } catch (e) { if (!(e instanceof Problem)) throw e; no.push(`${n}: ${(e as Error).message}`); }
      }
      if (!pictures.length) throw new Problem(`None of them can be started. ${no.join(' ')}`);
      const b: Batch = { at: new Date().toISOString(), pictures, guidance: a.guidance ? [a.guidance] : [], working: null }; saveBatch(b);
      record('batch.jsonl', { event: 'started', pictures: pictures.map((p) => p.name), refused: no });
      switching = true;
      try { return [{ type: 'text', text: `${describeBatch(b)}${no.length ? `\nNOT in the batch, tell Ted: ${no.join('; ')}` : ''}` }, ...(await handOut(b, false, a.show_first_color && pictures.filter((p) => p.stage === 'color').length > 1))]; } finally { switching = false; }
    });
  sittingTool('batch_next', 'The next step of a batch: puts the current batch picture away as you leave it, and opens the next one with exact instructions. Keep calling it, without asking Ted anything, until it tells you to stop. Also call it (current "none") when Ted comes back and wants to review what is ready. Say truthfully whether Ted is here: with ted_is_here false nothing opens on his screen and no approval code is given.',
    { current: z.enum(['done', 'problem', 'later', 'none']).describe('done: without Ted, this step is complete; with Ted, the picture is delivered and check_import has verified it. problem: it can\'t be done; say why in note, and it is left out. later: Ted puts it off, or goes on before replacing a delivered one in Tedography. none: no batch picture is open. Not needed after deliver for a photo: that opens the next one itself'),
      ted_is_here: z.boolean().describe('true only if Ted is answering in the chat now, to review pictures; false to go on without him'),
      note: z.string().max(400).optional().describe('something Ted should know or decide about the current picture'),
      guidance: z.string().max(400).optional().describe('what Ted said about color that applies to the rest of the batch, in his words') }, edits, async (a, cur) => {
      if (switching) throw new Blocked('PhotoBridge is changing the current picture.');
      const b = loadBatch(); if (!b) throw new Problem('There is no batch. Call start_batch with the pictures Ted names.');
      const w = b.working, e = w ? b.pictures.find((x) => x.name === w.name)! : null, mine = !!e && !!cur && cur.s.name === e.session;
      let closed: Content = [];
      // Opened for Ted's final approval, but something went wrong before he was shown it: show it now.
      const unseen = mine && !outcome(e!) && a.ted_is_here && (a.current === 'none' || a.current === 'done') && w!.step === 'final' && !w!.away && !cur!.s.setAside && !!cur!.s.pending?.held;
      if (mine && !outcome(e!) && !unseen) {
        if (a.current === 'none' && !cur!.s.setAside) throw new Problem(`${e!.name} is still open in the batch (${w!.step}). Say whether this step is done, a problem, or for later. Nothing was changed.`);
        if (a.current === 'done') {
          if (w!.step === 'color') {
            if (cur!.s.phase !== 'raw') throw new Problem(`${e!.name} is already in the Photoshop phase, but Ted has not approved its color. Call return_to_raw, then batch_next. Nothing was changed.`);
            if (w!.first && !rows('calls.jsonl').some((r) => r.session === cur!.s.name && r.ok && r.tool === 'compare_before_after' && r.args?.open_in_preview && r.at > w!.at)) throw new Problem(`${e!.name} is the color check: show it to Ted first (compare_before_after with open_in_preview true, then waiting_for_ted), and go on when he is happy. If he doesn't want to see it, call batch_next with current "later". Nothing was changed.`);
          } else if (w!.step !== 'finish') {
            throw new Problem(`${e!.name} is not delivered yet, and each picture is completed before the next. ${cur!.s.phase === 'raw' && e!.kind === 'slide' ? 'When Ted approves the color, call start_photoshop_editing and dustmagic_start. Then' : 'Now'} ${AFTER_DUSTMAGIC}. ${lastSteps(e!)} If he puts it off, use "later". Nothing was changed.`);
          } else if (!cur!.s.pending) throw new Problem(`${e!.name} is not prepared yet: call request_delivery first. Nothing was changed.`);
        }
        const keep = (a.current === 'done' && w!.step === 'finish') || (a.current === 'later' && w!.step !== 'color' && codeCurrent(cur!));
        if (comparing.has(cur!.s.name)) closed = await closeComparison(cur!);
        if (!cur!.s.setAside) await cur!.exclusive('batch_next', () => cur!.setAside(`batch: ${a.current === 'done' ? `${w!.step} done` : a.current}${a.note ? `; ${a.note}` : ''}`.slice(0, 200), keep));
        if (a.current === 'done') { if (w!.step === 'color') { e!.stage = 'review'; if (w!.first) e!.colorApproved = true; } else e!.stage = 'final'; }
        else if (a.current === 'problem') e!.stage = 'problem';
        else if (a.current === 'later') { if (!w!.first) e!.later = true; if (w!.first) e!.stage = 'review'; else if (w!.step === 'final' && !keep) e!.stage = 'finish'; }
        record('batch.jsonl', { event: a.current, name: e!.name, step: w!.step, stage: e!.stage, note: a.note ?? null });
      } else if (!unseen) {
        if (e && outcome(e) === 'delivered' && !importVerified(e.session!) && (a.current === 'done' || a.current === 'none')) throw new Problem(['failed', 'ambiguous'].includes(importOutcome(e.session!) ?? '') ? `${e.name} is delivered, but check_import did not verify it (${importOutcome(e.session!)}). Tell Ted what it found and let him decide; check again once it is put right. If he wants to go on as it is, call batch_next with current "later". Nothing was changed.` : e.kind === 'photo' ? `${e.name} is delivered, but its import into Tedography has not been checked. Call check_import (Tedography imports it by itself), and go on once it is verified. If Ted wants to go on without that now, call batch_next with current "later". Nothing was changed.` : `${e.name} is delivered, but its place in Tedography has not been checked. Ask Ted to finish it (${TEDO(e)}); when he says it is done, call check_import, and go on once it is verified. If he wants to go on without that now, call batch_next with current "later". Nothing was changed.`);
        refuseUnfinished(cur);
      }
      if (e && a.note) e.note = a.note;
      if (a.guidance) b.guidance.push(a.guidance);
      if (a.current === 'none' && a.ted_is_here) for (const x of b.pictures) delete x.later;
      b.working = null; saveBatch(b);
      switching = true; try { return [...closed, ...(await handOut(b, a.ted_is_here))]; } finally { switching = false; }
    });
  /** Waits for a photo's import, checks it and records the outcome; a verified picture's working files are cleared. */
  const importCheck = async (s: Session, waitMs?: number, withNext = true): Promise<{ outcome: string; content: Content }> => {
    await awaitImport(s.s, waitMs);
    const r = await checkImport(s.s, s.checkOriginals());
    if (r.importedFile) { const m = await s.checkMetadata(r.importedFile); r.lines.splice(2, 0, ...m); if (m.some((l) => /PROBLEM/.test(l)) && r.outcome === 'verified') r.outcome = 'failed'; }
    const self = r.importedFile ? await selfCheck(s.s, r.importedFile) : null; // change E: what Claude Code used to check by hand
    if (self) { r.lines.push(...describeSelfCheck(self)); if (self.problems.length) r.outcome = 'failed'; else if (self.questions.length && r.outcome === 'verified') r.outcome = 'ambiguous'; }
    const tm = r.outcome === 'verified' ? pictureTiming(s.s, r.importedAt) : null;
    record('sessions.jsonl', { session: s.s.name, event: 'import checked', outcome: r.outcome, importedFile: r.importedFile, importedAt: r.importedAt, timing: tm?.row ?? null, selfCheck: self });
    const cleared = r.outcome === 'verified' ? `\n${await tidy(s)}` : ''; // last: the outcome is already recorded
    const cn = notesFor(s.s.name), inBatch = withNext && r.outcome === 'verified' && withTed(s) ? '\nBatch: this picture is complete. Tell Ted the outcome and, in the same turn, call batch_next with current "done", ted_is_here true.' : '';
    return { outcome: r.outcome, content: [{ type: 'text', text: `IMPORT CHECK (${s.s.stem}): ${r.outcome.toUpperCase()}.\n${r.lines.join('\n')}${tm ? `\n${tm.text}` : ''}${cleared}${cn.length ? `\nNotes from Claude Code on this picture:\n${describeNotes(cn)}` : ''}${inBatch}` }] };
  };
  /** Batch photos with Ted (his request, 30 Dec 2026): the import check and the next picture follow in the same step, so he waits less. An import that
   *  is not verified stops here: the next picture is not opened. Never throws, because the delivery itself stands. */
  const afterDelivery = async (s: Session, goOn: boolean): Promise<Content> => {
    const e = withTed(s); if (!e || e.kind !== 'photo' || !s.s.delivered || switching) return [];
    let done: Content = [], verified = false, step = 'check_import', t = performance.now(); switching = true;
    const log = (ok: boolean, out: Content, error?: string) => record('calls.jsonl', { session: step === 'check_import' ? s.s.name : current()?.s.name ?? null, tool: step, args: { after: 'deliver' }, ok, ...(error ? { error: error.slice(0, 300) } : {}), ms: Math.round(performance.now() - t), images: out.filter((c) => c.type === 'image').length, ...(step === 'batch_next' ? { from: s.s.name } : {}) });
    try {
      const r = await importCheck(s, Math.min(IMPORT_WAIT_IN_DELIVER, Number(process.env.PB_IMPORT_WAIT_MS ?? IMPORT_WAIT_IN_DELIVER)), false); done = r.content; verified = r.outcome === 'verified'; log(true, done);
      if (!verified) return [...done, { type: 'text', text: r.outcome === 'not imported yet' ? 'THE BATCH WAITS HERE: the next picture was not opened. Call check_import now, in this turn: it waits longer for the import.' : 'THE BATCH STOPS HERE: the next picture was not opened. Tell Ted exactly what the check found and let him decide.' }];
      if (!goOn) return [...done, { type: 'text', text: 'This picture is complete. Ted wants to stop here, so the next one was not opened. When he wants to go on, call batch_next with current "done", ted_is_here true.' }];
      step = 'batch_next'; t = performance.now(); const b = loadBatch()!; b.working = null; saveBatch(b); const next = await handOut(b, true); log(true, next);
      return [...done, { type: 'text', text: 'This picture is complete: tell Ted so in one line, at the start of the message in which you show him what follows. Don\'t call check_import or batch_next for it.' }, ...next];
    } catch (x) {
      log(false, [], (x as Error).message);
      return [...done, { type: 'text', text: `The picture above IS DELIVERED${verified ? ' and its import is verified' : ', but its import has not been checked'}. After that, PhotoBridge could not go on: ${(x as Error).message} ${verified ? 'Tell Ted, then call batch_next with current "done", ted_is_here true.' : 'Call check_import now.'}` }];
    } finally { switching = false; }
  };

  sittingTool('check_import', 'After delivery. A photo: call it straight after deliver, in the same turn (not in a batch, where deliver has done it, unless deliver says so); Tedography imports the approved picture by itself, and this waits for it (up to 45 seconds). A slide: call it when Ted says he has replaced the display (Use Finished Edit as Display → Replace). Finds the JPEG in Tedography\'s library and checks it is exactly this delivery\'s file, with its size, orientation and metadata, and that the original is unchanged (for a slide also Tedography\'s Library copy). Outcome: not imported yet, verified, failed, or ambiguous (needs investigation). Report the outcome to Ted in one line. Changes nothing in Tedography or on ShMedia. Once verified, it clears PhotoBridge\'s own large working files for this picture from the Mac.',
    { session: z.string().max(80).optional().describe('the session to check; omit for the current one') }, edits, async (a, cur) => {
      const k = a.session && a.session !== cur?.s.name ? knownSessions().find((x) => x.name === a.session) : null;
      if (a.session && a.session !== cur?.s.name && !k) throw new Problem(`No PhotoBridge session named ${a.session}.`);
      const s = k ? new Session(k.file) : cur;
      if (!s) throw new Problem('There is no current session.');
      return (await importCheck(s)).content;
    });

  const img = async (s: Session, file: string, caption: string, renderMs = 0): Promise<Content> => {
    const p = await s.payload(file);
    return [{ type: 'text', text: `${caption} (${p.w} × ${p.h} px sent${renderMs ? `; RAW render ${(renderMs / 1000).toFixed(1)} s` : ''}).` }, { type: 'image', data: p.data, mimeType: 'image/jpeg' }];
  };
  const whole = async (s: Session, long: number, tag: string, caption: string): Promise<Content> => {
    const { docId, renderMs } = await s.currentDoc();
    const file = s.nextPreview(tag);
    await s.exportFrom(docId, [{ path: file, format: 'jpg', long, quality: 10 }]);
    const { W, H } = await s.dims(docId);
    return [...(await img(s, file, `${caption} Whole image, ${W} × ${H} px at full size`, renderMs)), ...(await measured(s, file))];
  };
  /** NEF: the library JPEG, reduced, or null if the session has none or it can't be read. */
  const libraryJpeg = async (s: Session): Promise<Buffer | null> => {
    const f = s.s.libraryJpeg; if (!f) return null;
    if (jpegCache?.file !== f) try { jpegCache = { file: f, image: await referenceImage(f) }; } catch { return null; }
    return jpegCache!.image;
  };
  /** One line on how the picture in file compares with the library JPEG. Only advice: a failure never stops an edit. */
  const measured = async (s: Session, file: string): Promise<Content> => {
    const ref = await libraryJpeg(s); if (!ref) return [];
    try { return [{ type: 'text', text: describeAgainst(await against(ref, await referenceImage(file))) }]; } catch { return []; }
  };
  const showLibraryJpeg = async (s: Session): Promise<Content> => {
    const ref = await libraryJpeg(s); if (!ref) return [];
    return [{ type: 'text', text: 'THE JPEG TED HAS NOW: Tedography shows this version, and the finished edit will replace it. Ted may have corrected its brightness, color and crop years ago. Your edit starts from the unedited NEF, so match what is good in this JPEG (above all the brightness of faces and main subjects) and then improve on it. Depart from its brightness, color or crop only for a reason, and tell Ted the reason. Each whole preview says how the edit measures against it.' }, { type: 'image', data: ref.toString('base64'), mimeType: 'image/jpeg' }];
  };
  const notesText = (n: string[]) => (n.length ? `\n${n.join('\n')}` : '');

  // ---- Status ----
  tool('session_status', 'The session: which picture, the phase (RAW or Photoshop), current settings, last change, whether editing is blocked, DustMagic state, and counts so far.', {}, reads, async (_a, s) => {
    if (s.g.outstanding) await s.g.reconcile();
    return [{ type: 'text', text: JSON.stringify(s.status(), null, 1) }];
  });

  // ---- RAW phase ----
  tool('raw_get_settings', 'Camera Raw settings in effect for the RAW render (global sliders, white balance, geometry, masks present).', {}, reads, async (_a, s) => {
    const notes = s.s.phase === 'raw' ? s.checkSidecar() : [];
    if (s.s.phase === 'raw') await s.ensureRender();
    return [{ type: 'text', text: JSON.stringify(s.settings(), null, 1) + notesText(notes) }];
  });
  tool('raw_set_settings', 'Global: changes the whole picture. Use it only if the whole picture needs it; if it already looks good except in some areas, correct those through masks in the Photoshop phase instead. Change Camera Raw global settings (only the ones given), re-render from the source file and return a whole-image preview. RAW phase only. Temperature or tint switches white balance to Custom.',
    { ...sliderShape, lens_correction: z.boolean().optional().describe('NEF photos only: Camera Raw\'s profile for the lens (distortion, dark corners, color fringes)'), preview_long_edge: z.number().int().min(600).max(2400).default(1600) }, edits, async (a, s) => {
      const { preview_long_edge, lens_correction, ...vals } = a as any;
      const values = Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== undefined)) as Record<string, number>;
      if (!Object.keys(values).length && lens_correction === undefined) throw new Problem('No settings given.');
      const lens = lens_correction === undefined ? [] : await s.setLensCorrection(lens_correction); // first: refused as a whole if the lens has no profile
      const notes = [...lens, ...(Object.keys(values).length ? s.setSliders(values) : [])];
      return [...(await whole(s, preview_long_edge, 'raw', `Applied: ${s.s.revisions[s.s.rev]!.label}.`)), ...(notes.length ? [{ type: 'text' as const, text: notes.join('\n') }] : [])];
    });
  tool('raw_reset_adjustments', 'Remove all global slider and white-balance settings (back to Camera Raw defaults on the starting framing). Geometry and any masks are kept. RAW phase only. Returns a preview.',
    { preview_long_edge: z.number().int().min(600).max(2400).default(1600) }, edits, async (a, s) => {
      const notes = s.resetAdjustments();
      return [...(await whole(s, a.preview_long_edge, 'reset', 'Adjustments reset.')), ...(notes.length ? [{ type: 'text' as const, text: notes.join('\n') }] : [])];
    });
  tool('raw_geometry', 'Change geometry in the RAW render: rotate a quarter turn, straighten (degrees; positive turns the picture clockwise), and/or move crop edges (percent of the displayed width or height; positive moves the edge inward, negative outward, within the captured picture). RAW phase only. Returns a preview.',
    { rotate: z.enum(['cw', 'ccw']).optional(), straighten_degrees: z.number().min(-10).max(10).optional(), crop: z.object({ left: z.number().min(-10).max(40).optional(), top: z.number().min(-10).max(40).optional(), right: z.number().min(-10).max(40).optional(), bottom: z.number().min(-10).max(40).optional() }).optional(), preview_long_edge: z.number().int().min(600).max(2400).default(1600) },
    edits, async (a, s) => {
      if (!a.rotate && !a.straighten_degrees && !a.crop) throw new Problem('No geometry change given.');
      if (s.s.frameUnconfirmed && s.s.phase === 'raw') await s.ensureRender();
      const notes = s.setGeometry({ rotate: a.rotate ?? null, straighten: a.straighten_degrees, insets: a.crop });
      return [...(await whole(s, a.preview_long_edge, 'geometry', `Applied: ${s.s.revisions[s.s.rev]!.label}.`)), { type: 'text', text: notes.join('\n') }];
    });

  tool('adjust_in_camera_raw', 'Let Ted adjust the picture himself in Camera Raw\'s own window: the angle and crop, or its other settings. ONLY when he asks for it ("let me check the angle", "let me adjust it myself"), never as a routine step. RAW phase only; make your own correction first, unless he wants to start himself. step "open" opens the window on his screen with the current settings and says what to tell him. step "finished", after he says he is finished, takes over what he set and returns a preview; he may also have changed nothing.',
    { step: z.enum(['open', 'finished']), preview_long_edge: z.number().int().min(600).max(2400).default(1600) }, edits, async (a, s) => {
      if (a.step === 'open') { const notes = await s.openForTed(); return [{ type: 'text', text: `${FOR_TED}${notesText(notes)}` }]; }
      const r = await s.finishForTed();
      return r.changed ? [...(await whole(s, a.preview_long_edge, 'by-ted', 'As Ted left it in Camera Raw.')), { type: 'text', text: r.text }] : [{ type: 'text', text: r.text }];
    });

  // ---- Views ----
  tool('preview_whole', 'A whole-image preview of the current state (RAW render or Photoshop document, all visible layers), converted to sRGB.',
    { long_edge: z.number().int().min(600).max(2400).default(1600) }, reads, async (a, s) => whole(s, a.long_edge, 'whole', 'Current state.'));
  tool('preview_region', 'A region of the current state at native resolution (1 image pixel = 1 preview pixel), for judging detail: skin, dust, scratches, sharpness, noise. Regions wider or taller than 2048 px are reduced and say so.',
    { region }, reads, async (a, s) => {
      const { docId, renderMs } = await s.currentDoc(); const { W, H } = await s.dims(docId);
      const r = s.toPx(W, H, a.region); const big = Math.max(r[2], r[3]) > 2048;
      const file = s.nextPreview('region');
      await s.exportFrom(docId, [{ path: file, format: 'jpg', quality: 10, region: r, long: big ? 2048 : null }]);
      return img(s, file, `Region x ${r[0]}–${r[0] + r[2]}, y ${r[1]}–${r[1] + r[3]} of ${W} × ${H}${big ? ', REDUCED to fit 2048 px' : ', native resolution'}`, renderMs);
    });
  /** What the finished picture is compared with: a revision, with the version Ted already has. */
  const beforeFor = (s: Session) => s.onDelivered ? 'photoshop_start' as const : 'start' as const;
  /** Before and after, for ChatGPT and (open_in_preview) for Ted. */
  const compare = async (s: Session, a: { before: 'start' | 'photoshop_start'; region?: z.infer<typeof region>; long_edge: number; open_in_preview: boolean }): Promise<Content> => {
      if (a.before === 'photoshop_start' && s.s.phase !== 'photoshop') throw new Problem('Photoshop editing has not started.');
      const atPs = s.onDelivered ? 'the version delivered earlier' : 'Photoshop start';
      const kept = s.s.ps?.parked ? s.keptPicture() : null; let W: number, H: number; // the finished picture as it was put away: Photoshop isn't needed
      const cur = kept ?? s.p('before', 'current.tif'), docId = kept ? 0 : (await s.currentDoc()).docId;
      if (kept) { const m = await sharp(kept).metadata(); W = m.width!; H = m.height!; } else ({ W, H } = await s.dims(docId));
      const beforeTif = a.before === 'start' ? await s.startTiff() : s.p('before', 'photoshop-start.tif');
      if (!kept) await s.exportFrom(docId, [{ path: cur, format: 'tif8' }]);
      const r = a.region ? s.toPx(W, H, a.region) : null;
      const shape = (f: string) => { let p = sharp(f); if (r) p = p.extract({ left: r[0], top: r[1], width: r[2], height: r[3] }); const lim = r ? 2048 : a.long_edge; return p.resize({ width: lim, height: lim, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer(); };
      const out: Content = [{ type: 'text', text: `Before (${a.before === 'start' ? 'the start' : atPs}) then after (current)${r ? `, region x ${r[0]}–${r[0] + r[2]}, y ${r[1]}–${r[1] + r[3]} at native resolution` : ', whole image'}. Full-resolution files for Ted to open in Photoshop and switch between (give him the paths when you ask for an approval). Before: ${beforeTif} After: ${cur}` }];
      const bufs = { before: await shape(beforeTif), after: await shape(cur) };
      const fr = a.before === 'start' ? s.framingChange() : null;
      if (fr) {
        const orig = await s.startTiff('start'), kept = 100 * fr.share;
        out.push({ type: 'text', text: `The framing has changed since the start: the current crop has ${kept.toFixed(1)}% of the original framing's area (${kept <= 100 ? `${(100 - kept).toFixed(1)}% removed` : 'wider than at the start'}). Before and after below both have the CURRENT framing, so they do not show the crop.${(await sameLook(bufs.before, bufs.after)) ? ' They are identical here: only the framing has changed.' : ''} To judge the crop, Ted compares this file, in the original framing, with After: ${orig}` });
        if (!r) { const { data, info } = await sharp(orig).resize({ width: Math.min(a.long_edge, 1200), height: Math.min(a.long_edge, 1200), fit: 'inside' }).toBuffer({ resolveWithObject: true });
          const pts = fr.corners.map((p) => `${(p.x * info.width).toFixed(1)},${(p.y * info.height).toFixed(1)}`), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><path fill-rule="evenodd" fill="#000" fill-opacity="0.5" d="M0,0H${info.width}V${info.height}H0Z M${pts.join('L')}Z"/><polygon points="${pts.join(' ')}" fill="none" stroke="#fff" stroke-width="3"/></svg>`;
          const buf = await sharp(data).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 85 }).toBuffer();
          writeFileSync(s.nextPreview('compare-framing'), buf); out.push({ type: 'text', text: 'ORIGINAL FRAMING (the current crop is outlined; what it leaves out is darkened)' }, { type: 'image', data: buf.toString('base64'), mimeType: 'image/jpeg' }); }
      }
      for (const label of ['before', 'after'] as const) {
        const buf = bufs[label]; const file = s.nextPreview(`compare-${label}`); writeFileSync(file, buf);
        const p = await s.payload(file); out.push({ type: 'text', text: label.toUpperCase() }, { type: 'image', data: p.data, mimeType: 'image/jpeg' });
      }
      if (a.open_in_preview) {
        const items = [{ label: 'Before', file: beforeTif }, { label: 'After', file: cur }, ...(fr ? [{ label: 'Original', file: await s.startTiff('start') }] : [])]; // Before and After next to each other: they line up exactly
        const pv = await openInPreview(items, s.p('review'), { name: s.s.stem.replace(/__tdg[0-9a-f]+$/, '') }); // the photo's own name, without Tedography's working-name code
        if (pv.opened.length) comparing.set(s.s.name, Promise.resolve());
        out.push({ type: 'text', text: pv.opened.length
          ? `Opened in Preview for Ted, on top of each other, each filling the screen, BEHIND his browser window. Tell him: click Preview in the Dock to see them; Command-\` flips to the next one, Shift-Command-\` goes back, and the window title says which one he is looking at. In order, front first: ${items.map((i) => i.label === 'Original' ? 'Original (the original framing)' : i.label === 'Before' ? `Before (${a.before === 'start' ? 'the start' : atPs}${fr ? ', current framing' : ''})` : 'After (current)').join(', ')} (full resolution${r ? '; the whole image, not just the region' : ''})${pv.closedEarlier ? `, replacing ${pv.closedEarlier} earlier PhotoBridge comparison window(s)` : ''}. When Ted accepts, PhotoBridge closes these windows by itself; don't ask him to.${pv.problem ? ` Note: ${pv.problem}.` : ''}`
          : `Preview could not be opened (${pv.problem}). Give Ted the file paths above instead.` });
      }
      return out;
  };
  tool('compare_before_after', 'Two images, before then after, of the whole image or a region. "start" is the starting render (SlideScan\'s settings for a slide, as shot for a photo) with the current geometry, so that the two pictures line up; "photoshop_start" is the image when Photoshop editing began. If the framing has changed since the start, a whole-image comparison with "start" also returns the ORIGINAL FRAMING with the current crop outlined: judge a crop from that one. Also returns the full-resolution file paths, for Ted, who cannot see the images in the chat. open_in_preview: true also opens the full-resolution before and after (and the original framing, if the framing has changed) in Preview, on top of each other, on Ted\'s Mac, replacing PhotoBridge\'s earlier comparison windows; use it only at Ted\'s review points (for example a slide\'s color and crop before DustMagic), not during intermediate iterations and not for the FINISHED picture: request_delivery opens that comparison itself, together with the approval code. It changes no image, setting or approval code; if Preview cannot be opened the comparison is returned as usual with the reason.',
    { before: z.enum(['start', 'photoshop_start']).default('start'), region: region.optional(), long_edge: z.number().int().min(600).max(1600).default(1200), open_in_preview: z.boolean().default(false) }, reads, async (a, s) => {
      if (a.open_in_preview && away(s)) a.open_in_preview = false; // Ted isn't here to look
      const out = await compare(s, a);
      if (a.open_in_preview && !a.region && !codeCurrent(s) && maybeFinal(s)) out.push({ type: 'text', text: ONE_APPROVAL });
      return out;
    });

  // ---- Transition ----
  tool('start_photoshop_editing', 'Move from RAW editing to Photoshop editing: render the current RAW settings once more and save them as the Photoshop working document (a PSD in the session folder). After this, RAW settings and geometry are fixed; masks, local adjustments and DustMagic become available. Do this once the global look and framing are right.', {}, edits, async (_a, s) => {
    const r = await s.startPhotoshop();
    return [{ type: 'text', text: `Photoshop phase started. Working document: ${r.psd.split('/').pop()}. RAW settings fixed at revision ${s.s.ps!.fromRev} (${s.s.revisions[s.s.ps!.fromRev]!.label}).${notesText(r.notes)}` }];
  });
  tool('return_to_raw', 'Go back to RAW editing. Photoshop layers, masks and DustMagic work do NOT carry over to a new render (the PSD file is kept). Without confirm_discard it only reports what would not carry over.',
    { confirm_discard: z.boolean().default(false) }, edits, async (a, s) => [{ type: 'text', text: await s.returnToRaw(a.confirm_discard) }]);

  // ---- Masks and local adjustments ----
  tool('make_mask', 'Create (or replace) a named mask on the Photoshop document from ellipses placed over faces or other areas, optionally limited to skin tones (Photoshop Color Range, skin tones with face detection). Returns the mask overlaid in red on the image so it can be checked before adjusting.',
    { name: z.string().regex(/^[\w ]{1,30}$/), ellipses: z.array(ellipse).min(1).max(12), skin_tones_only: z.boolean().default(true), feather_px: z.number().min(0).max(200).default(30), fuzziness: z.number().int().min(5).max(80).default(20), overlay_region: region.optional() },
    edits, async (a, s) => {
      const r = await s.makeMask(a.name, a.ellipses, { skinOnly: a.skin_tones_only, featherPx: a.feather_px, fuzziness: a.fuzziness });
      return [{ type: 'text', text: `Mask "${a.name}": covers ${r.coverage}% of the image; bounds ${r.bounds ? r.bounds.join(', ') : 'empty'} px.` }, ...(await overlay(s, a.name, a.overlay_region))];
    });
  tool('refine_mask', 'Refine a named mask: add or subtract ellipses, refine the edge (Photoshop\'s Select and Mask controls), grow (positive) or shrink (negative) it in pixels, soften it, in that order. Adjustments already made through the mask keep the old shape until applied again with local_adjustment (same name).',
    { name: z.string(), add: z.array(ellipse).max(8).default([]), subtract: z.array(ellipse).max(8).default([]), grow_px: z.number().min(-100).max(100).default(0), soften_px: z.number().min(0).max(200).default(0), ellipse_feather_px: z.number().min(0).max(200).default(30),
      edge: z.object({ radius_px: z.number().min(0).max(100).default(0).describe('re-detect the edge within this distance; try 5 to 20 for hair or foliage'), smart_radius: z.boolean().default(true).describe('narrower on hard edges, wider on soft ones'), smooth: z.number().int().min(0).max(100).default(0).describe('even out a jagged outline'), contrast: z.number().min(0).max(100).default(0).describe('harden a soft edge, %'), shift: z.number().min(-100).max(100).default(0).describe('move a soft edge out (positive) or in (negative), %; needs a soft edge') }).optional(),
      overlay_region: region.optional() },
    edits, async (a, s) => {
      const r = await s.refineMask(a.name, { add: a.add, subtract: a.subtract, expandPx: a.grow_px, featherPx: a.soften_px, edgeFeatherPx: a.ellipse_feather_px, edge: a.edge ? { radius: a.edge.radius_px, smart: a.edge.smart_radius, smooth: a.edge.smooth, contrast: a.edge.contrast, shift: a.edge.shift } : null });
      return [{ type: 'text', text: `Mask "${a.name}" refined: covers ${r.coverage}% of the image.` }, ...(await overlay(s, a.name, a.overlay_region))];
    });
  tool('show_mask', 'Show one or more named masks over the current image, whole or a region, in colour or as the black-and-white mask itself. Use a region at native resolution to judge edges. Changes nothing.', { name: z.string(), region: region.optional().describe('omit for the whole image; a region up to 2048 px on its longer side is shown at native resolution'), also: z.array(z.string()).max(6).default([]).describe('more masks to show together, each in its own colour'), view: z.enum(['overlay', 'black_and_white']).default('overlay').describe('black_and_white shows the mask itself: white is fully selected, grey partly'), color: z.enum(['red', 'green', 'blue', 'yellow']).default('red').describe('overlay colour; choose one that stands out from the subject') }, reads, async (a, s) => overlay(s, a.name, a.region, a));
  const COLORS: Record<string, number[]> = { red: [255, 30, 30], green: [0, 230, 60], blue: [30, 90, 255], yellow: [255, 235, 0], magenta: [255, 0, 255], cyan: [0, 235, 235], orange: [255, 140, 0] };
  async function overlay(s: Session, name: string, reg?: { x: number; y: number; w: number; h: number }, o: { also?: string[]; view?: 'overlay' | 'black_and_white'; color?: string } = {}): Promise<Content> {
    const { docId } = await (s.requirePs(), s.currentDoc()); const { W, H } = await s.dims(docId);
    const names = [name, ...(o.also ?? []).filter((n) => n !== name)], have = await s.maskNames(), miss = names.filter((n) => !have.includes(n));
    if (miss.length) throw new Problem(`No mask named ${miss.map((m) => `"${m}"`).join(', ')}. Masks: ${have.join(', ') || 'none yet'}.`);
    const first = o.color ?? 'red', cols = [first, ...Object.keys(COLORS).filter((c) => c !== first)], bw = o.view === 'black_and_white';
    const r = reg ? s.toPx(W, H, reg) : null, big = !!r && Math.max(r[2], r[3]) > 2048, file = s.nextPreview('mask');
    await s.exportFrom(docId, [{ path: file, format: 'jpg', quality: 10, overlays: names.map((n, i) => ({ name: n, rgb: COLORS[cols[i]!]! })), maskOnly: bw, region: r, long: r ? (big ? 2048 : null) : 1400 }]);
    return img(s, file, `Mask ${bw ? `${names.map((n) => `"${n}"`).join(' + ')} in black and white` : names.map((n, i) => `"${n}" in ${cols[i]}`).join(', ')}, ${r ? `region x ${r[0]}–${r[0] + r[2]}, y ${r[1]}–${r[1] + r[3]} of ${W} × ${H}, ${big ? 'REDUCED to fit 2048 px' : 'native resolution'}` : 'whole image'}`);
  }
  /** After making masks: the whole image, plus the region asked for at native resolution. */
  const masksMade = async (s: Session, m: MaskInfo[], reg?: { x: number; y: number; w: number; h: number }): Promise<Content> => {
    const also = m.slice(1).map((x) => x.name);
    return [{ type: 'text', text: m.map((x) => `Mask "${x.name}": covers ${x.coverage}% of the image; left ${x.bounds[0]}%, top ${x.bounds[1]}%, right ${x.bounds[2]}%, bottom ${x.bounds[3]}%.`).join('\n') },
      ...(await overlay(s, m[0]!.name, undefined, { also })), ...(reg ? await overlay(s, m[0]!.name, reg, { also }) : [])];
  };
  const HIGH_OVERLAP = 0.2; // of the smaller mask
  const maskName = z.string().regex(/^[\w ]{1,30}$/), grow = z.number().int().min(-50).max(50).default(0).describe('grow (positive) or shrink (negative) the edge, px');
  const soft = z.number().min(0).max(200).default(1.5).describe('soften the edge, px; Photoshop\'s own selections are almost hard-edged'), native = region.optional().describe('also return this region at native resolution, to check the edge');
  tool('select_area', 'Create (or replace) a named mask with Photoshop\'s automatic selection: the main subject (all the people together in a group), the background (everything except the subject, including the sky) or the sky. Runs on Ted\'s Mac. Check the overlay: what Photoshop calls the subject may not be what you want. For one person or object use select_objects.',
    { name: maskName, area: z.enum(['subject', 'background', 'sky']), grow_px: grow, feather_px: soft, overlay_region: native }, edits, async (a, s) => masksMade(s, await s.selectArea(a.name, a.area, { growPx: a.grow_px, featherPx: a.feather_px }), a.overlay_region));
  tool('select_objects', 'Create (or replace) masks of individual people or objects with Photoshop\'s Object Selection: give each a name and a box drawn round the whole person or object (slightly loose is fine; include hats, hands and feet, but as little of other people as possible). Works in groups where people overlap. If a box holds two whole people Photoshop selects both, so name everyone in the same call: PhotoBridge then gives any shared part to the smaller mask. A HIGH OVERLAP warning (20% or more) names the masks to inspect carefully, with a close-up of the worst one. All are made in one undoable step, about 3 s each, and shown in different colours. A mask is the whole figure including clothes: for a face, intersect it with an ellipse mask (combine_masks).',
    { objects: z.array(z.object({ name: maskName, box: region })).min(1).max(6), separate: z.boolean().default(true).describe('where masks overlap, keep the shared part only in the smaller one; false to allow overlaps, such as a hat within a person'), grow_px: grow, feather_px: soft, overlay_region: native }, edits, async (a, s) => {
      const r = await s.selectObjects(a.objects, { growPx: a.grow_px, featherPx: a.feather_px, separate: a.separate });
      const all = [...r.notes].sort((x, y) => y.share - x.share), high = all.filter((n) => n.share >= HIGH_OVERLAP), low = all.filter((n) => n.share < HIGH_OVERLAP), out: Content = [];
      if (high.length) out.push({ type: 'text', text: `WARNING: HIGH OVERLAP. Inspect these masks at native resolution before adjusting through them: ${[...new Set(high.flatMap((n) => n.names))].map((n) => `"${n}"`).join(', ')}.\n${high.map((n) => n.text).join('\n')}\nThe split can leave stray patches or a wrong boundary where the people meet.` });
      if (low.length) out.push({ type: 'text', text: `Small overlap: ${low.map((n) => n.text).join(' ')}` });
      out.push(...(await masksMade(s, r.masks, a.overlay_region)));
      if (high[0]) { const [x, y, w, h] = high[0].area, [b, c] = high[0].names; // the worst case, close up, without being asked
        out.push({ type: 'text', text: `Close-up of the shared area of "${b}" and "${c}":` }, ...(await overlay(s, b, { x, y, w: Math.max(1, w), h: Math.max(1, h) }, { also: [c] }))); }
      return out;
    });
  tool('gradient_mask', 'Create (or replace) a named gradient mask. linear: full strength at "from" (and beyond it), fading to nothing at "to". radial: an ellipse, full strength in its middle, fading to nothing at its edge. "within" limits it to another mask, for example a linear gradient within the sky.',
    { name: maskName, type: z.enum(['linear', 'radial']), from: z.object({ x: pct, y: pct }).optional().describe('linear: where the mask is full'), to: z.object({ x: pct, y: pct }).optional().describe('linear: where it reaches zero'), ellipse: ellipse.extend({ w: z.number().min(1).max(200), h: z.number().min(1).max(200) }).optional().describe('radial: centre and full width and height'), solid: z.number().min(0).max(95).default(0).describe('radial: % of the ellipse, from the middle, at full strength'), smooth: z.boolean().default(true).describe('ease in and out; false for an even ramp'), invert: z.boolean().default(false).describe('for example radial + invert darkens towards the corners'), within: z.string().optional(), overlay_region: native },
    edits, async (a, s) => {
      if (a.type === 'linear' ? !a.from || !a.to : !a.ellipse) throw new Problem(a.type === 'linear' ? 'A linear gradient needs "from" and "to".' : 'A radial gradient needs "ellipse".');
      const g = a.type === 'linear' ? { type: 'linear' as const, from: a.from!, to: a.to!, smooth: a.smooth, invert: a.invert } : { type: 'radial' as const, center: { x: a.ellipse!.x, y: a.ellipse!.y }, w: a.ellipse!.w, h: a.ellipse!.h, solid: a.solid, smooth: a.smooth, invert: a.invert };
      return masksMade(s, await s.gradientMask(a.name, g, a.within ?? null), a.overlay_region);
    });
  tool('range_mask', 'Create (or replace) a named mask of the pixels in a brightness or color range: the way to select a cast shadow with an irregular edge. Always limit it with "within" (a person, a garment, a polygon), because other things share the same brightness. by "auto" finds the brightness that best separates the darker from the lighter part of that area, and reports it; use by "brightness" with from and to for an exact range, for example to leave out dark lettering or straps. by "color" takes the typical color of a small sample region. Measured on the picture without adjustment layers, so the mask stays valid after the shadow is lifted.',
    { name: maskName, by: z.enum(['auto', 'brightness', 'color']), within: z.string().optional(), keep: z.enum(['darker', 'lighter']).default('darker').describe('auto: which part to select'), from: pct.default(0).describe('brightness: darkest, 0 black to 100 white'), to: pct.default(100).describe('brightness: lightest'), sample: region.optional().describe('color: a small region of the wanted color only'), tolerance: z.number().min(0.5).max(20).default(4).describe('color: how different a color may be. 2 to 5 suits most things; above 7 it usually spreads to unrelated parts of the picture'), ignore_brightness: z.boolean().default(false).describe('color: match hue and saturation only'),
      softness: z.number().min(0).max(40).default(6).describe('how gradually the mask fades at the limits of the range'), smooth_px: z.number().min(0).max(20).default(2).describe('ignore texture finer than this (weave, pores, grain) when measuring'), min_area_px: z.number().int().min(0).max(100000).default(400).describe('drop patches and fill holes smaller than this; low values keep small detail'), feather_px: z.number().min(0).max(200).default(1.5), overlay_region: native },
    edits, async (a, s) => {
      if (a.by === 'color' && !a.sample) throw new Problem('A color range needs a "sample" region.');
      if (a.by === 'brightness' && a.to - a.from < 1) throw new Problem('"to" must be at least 1 above "from".');
      const r = await s.rangeMask(a.name, (W, H) => { if (a.by === 'color') { const [x, y, w, h] = s.toPx(W, H, a.sample!); return { by: 'color', sample: { x0: x, y0: y, x1: x + w, y1: y + h }, tolerance: a.tolerance, ignoreBrightness: a.ignore_brightness, softness: a.softness }; }
        return a.by === 'auto' ? { by: 'auto', keep: a.keep, softness: a.softness } : { by: 'brightness', from: a.from, to: a.to, softness: a.softness }; }, a.within ?? null, { smoothPx: a.smooth_px, minArea: a.min_area_px, featherPx: a.feather_px });
      return [{ type: 'text', text: `${r.split !== null ? `Split at brightness ${r.split.toFixed(1)}. ` : ''}Brightness ${a.within ? `within "${a.within}"` : 'of the image'} (5, 25, 50, 75, 95% of the pixels are darker): ${r.levels.map((l) => l.toFixed(0)).join(', ')}.` }, ...(await masksMade(s, r.info, a.overlay_region))];
    });
  tool('polygon_mask', 'Create (or replace) a named mask from polygons traced point by point: to outline a shadow or a garment, or to fence off an area for range_mask. Later polygons add to the mask or, with subtract, cut out of it (lettering, a strap). Place the points from a native-resolution preview_region, then check the edge with overlay_region.',
    { name: maskName, polygons: z.array(z.object({ points: z.array(z.object({ x: pct, y: pct })).min(3).max(120), subtract: z.boolean().default(false) })).min(1).max(12), within: z.string().optional().describe('limit it to another mask'), feather_px: soft, overlay_region: native },
    edits, async (a, s) => masksMade(s, await s.polygonMask(a.name, a.polygons, a.within ?? null, a.feather_px), a.overlay_region));
  tool('match_area', 'Bring a shaded area towards a sunlit area of the SAME material (shirt to shirt, skin to skin) with one curve each for red, green and blue: light is multiplied, so texture is kept, and the bluish cast of the shade is corrected too. PhotoBridge measures both areas (typical color, without adjustment layers) and works out the curves. brightness and color say how far to go; 100 is a full match, but a shadow is rarely convincing when removed completely, so start around 50 to 70, and lower on faces. The edge of the shadow is blended automatically if you give "within"; if a line still shows, try another edge_px, or lower the amounts. The outer edge of the mask must follow a real edge (chin, collar): one that stops in the middle of the shade shows as a line. Same name replaces it; both amounts 0 remove it. Returns the region given, or the whole image.',
    { name: maskName, mask: z.string().describe('the shaded area'), reference: region.optional().describe('a sunlit region of the same material'), reference_mask: z.string().optional().describe('or a mask of it; with both, their common part'), sample: region.optional().describe('measure the shade only here, if the mask covers more than one material'), brightness: z.number().min(0).max(100).default(60), color: z.number().min(0).max(100).default(60), within: z.string().optional().describe('a mask that holds both the shade and the sunlit part next to it (the garment, the face): the same one range_mask was limited to. Needed for a clean edge'), edge_px: z.number().min(0).max(100).default(24).describe('width of the band at the edge of the shadow where the correction fades with the light; 0 to use the mask exactly as it is'), preview_region: region.optional() },
    edits, async (a, s) => {
      if ((a.brightness || a.color) && !a.reference && !a.reference_mask) throw new Problem('Give a sunlit "reference" region or a "reference_mask".');
      const r = await s.matchArea(a.name, a.mask, { region: a.reference ?? null, mask: a.reference_mask ?? null }, a.sample ?? null, a.brightness, a.color, { within: a.within ?? null, px: a.edge_px });
      const head: Content = [{ type: 'text', text: r.off ? `Removed "${r.layer}".` : `Made "${r.layer}"${r.removed ? ' (replaced the earlier one)' : ''}: ${r.stops >= 0 ? '+' : ''}${r.stops.toFixed(2)} stops. Typical red, green, blue in %: shade ${r.from.join(', ')} → ${r.after.join(', ')}; sunlit reference ${r.to.join(', ')}.` }];
      if (!a.preview_region) return [...head, ...(await whole(s, 1600, 'match', 'After the match.'))];
      const docId = s.s.ps!.docId; const { W, H } = await s.dims(docId); const px = s.toPx(W, H, a.preview_region), file = s.nextPreview('match');
      await s.exportFrom(docId, [{ path: file, format: 'jpg', quality: 10, region: px, long: Math.max(px[2], px[3]) > 2048 ? 2048 : null }]);
      return [...head, ...(await img(s, file, 'After the match, region'))];
    });
  tool('combine_masks', 'Create (or replace) a named mask from existing ones: begin with "start", then add, subtract or intersect others in order. Examples: land = background subtract sky; one face = "ellipse mask" intersect "person mask". The masks used are kept. Partly selected edges multiply, so they stay soft.',
    { name: maskName, start: z.string(), steps: z.array(z.object({ op: z.enum(['add', 'subtract', 'intersect']), mask: z.string() })).max(8).default([]), invert_result: z.boolean().default(false), feather_px: z.number().min(0).max(200).default(0), overlay_region: native },
    edits, async (a, s) => {
      if (!a.steps.length && !a.invert_result) throw new Problem('Give at least one step, or invert_result.');
      return masksMade(s, await s.combineMasks(a.name, a.start, a.steps, a.invert_result, a.feather_px), a.overlay_region);
    });
  tool('list_masks', 'The names of the masks in the Photoshop document.', {}, reads, async (_a, s) => [{ type: 'text', text: `Masks: ${(await s.maskNames()).join(', ') || 'none yet'}.` }]);
  tool('delete_mask', 'Delete a named mask. Adjustments already made through it keep their own copy and are not changed.', { name: z.string() }, edits, async (a, s) => { await s.deleteMask(a.name); return [{ type: 'text', text: `Deleted the mask "${a.name}". Masks left: ${(await s.maskNames()).join(', ') || 'none'}.` }]; });
  tool('local_adjustment', 'Apply a local adjustment through a named mask (or to the whole image if mask is omitted), as Photoshop adjustment layers named "<name> - …". Calling again with the same name replaces it, so amounts can be iterated. brightness lifts mid-tones (curve, about 1 = 1/255 at mid-grey); contrast steepens the curve; saturation as Hue/Saturation; warmth toward yellow-red (positive) or blue-cyan; green_magenta toward green (positive) or magenta. Returns a preview of the region given, or of the whole image.',
    { name: z.string().regex(/^[\w ]{1,30}$/), mask: z.string().optional(), brightness: z.number().min(-60).max(60).default(0), contrast: z.number().min(-40).max(40).default(0), saturation: z.number().min(-60).max(60).default(0), warmth: z.number().min(-40).max(40).default(0), green_magenta: z.number().min(-40).max(40).default(0), preview_region: region.optional() },
    edits, async (a, s) => {
      const r = await s.localAdjustment(a.name, a.mask ?? null, a);
      const head: Content = [{ type: 'text', text: `${r.made.length ? `Made ${r.made.join(', ')}` : 'Removed'}${r.removed ? ` (replaced ${r.removed} earlier layer(s))` : ''}.` }];
      if (!a.preview_region) return [...head, ...(await whole(s, 1600, 'local', 'After the adjustment.'))];
      const docId = s.s.ps!.docId; const { W, H } = await s.dims(docId); const px = s.toPx(W, H, a.preview_region);
      const file = s.nextPreview('local'); await s.exportFrom(docId, [{ path: file, format: 'jpg', quality: 10, region: px, long: Math.max(px[2], px[3]) > 2048 ? 2048 : null }]);
      return [...head, ...(await img(s, file, 'After the adjustment, region'))];
    });

  tool('reduce_noise', 'Reduce noise or film grain in one masked area only, such as a grainy sky, leaving the rest of the picture sharp (Camera Raw\'s manual noise reduction, on Ted\'s Mac). For the whole picture, use noise_reduction in the RAW phase instead. Give a mask (select_area with area "sky" is usually right for a sky; keep branches, people and texture out of it). luminance removes grain, color removes coloured speckle; about 40 to 60 and 25 to 40 suit a grainy slide sky, and too much looks smeared or plastic. Makes a layer "<name> (noise reduction)" below the adjustment layers, as one undoable step. The same name replaces it; both amounts 0 remove it. Do dust and spot removal first. Returns the region before and after at native resolution: choose one that includes the mask\'s edge, and check for smearing or a visible boundary. Photoshop phase only.',
    { name: z.string().regex(/^[\w ]{1,30}$/), mask: z.string(), luminance: z.number().int().min(0).max(100), color: z.number().int().min(0).max(100).default(25), region: region.describe('what to show before and after; larger than 1000 px a side is cut to its centre') }, edits, async (a, s) => {
      s.requirePs(); const { docId } = await s.currentDoc(); const { W, H } = await s.dims(docId); const [x, y, w0, h0] = s.toPx(W, H, a.region);
      const w = Math.min(1000, w0), h = Math.min(1000, h0), px: [number, number, number, number] = [Math.round(x + (w0 - w) / 2), Math.round(y + (h0 - h) / 2), w, h];
      const shot = async (tag: string) => { const f = s.nextPreview(tag); await s.exportFrom(docId, [{ path: f, format: 'jpg', quality: 11, region: px, long: null }]); return f; };
      const before = await shot('noise-before'), r = await s.reduceNoise(a.name, a.mask, a.luminance, a.color), after = await shot('noise-after');
      const file = s.nextPreview('noise'), pair = await sharp({ create: { width: 2 * w + 12, height: h, channels: 3, background: '#fff' } }).composite([{ input: await sharp(before).png().toBuffer(), left: 0, top: 0 }, { input: await sharp(after).png().toBuffer(), left: w + 12, top: 0 }]).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
      writeFileSync(file, pair);
      return [{ type: 'text', text: `${r.made ? `Noise reduced through "${a.mask}": luminance ${a.luminance}, color ${a.color}${r.removed ? ' (replaced the earlier layer)' : ''}` : `Removed "${a.name} (noise reduction)"`}, as one step.` }, ...(await img(s, file, `Before | after, x ${px[0]}–${px[0] + w}, y ${px[1]}–${px[1] + h} of ${W} × ${H}, native resolution`))];
    });

  // ---- Spot removal ----
  tool('remove_spots', 'Remove small unwanted marks or objects with Photoshop\'s Remove Tool: lens flare spots, sensor dust, a distant boat, a piece of litter. Give one ellipse per mark, covering all of it with a little margin; find its position first in a native-resolution preview_region. Works on a separate layer ("Retouch") below all adjustment layers, as one undoable step, on Ted\'s Mac with generative AI off. Returns before and after, side by side, at native resolution: check each for smears, repeated texture or lost detail, and undo if it is worse. Not yet tested on faces, people, large or complex objects, or marks that cross an important edge: leave those to Ted. Not for scratches or dust on scanned slides: DustMagic does that better. Photoshop phase only. If DustMagic is needed too, use it first.',
    { spots: z.array(z.object({ x: pct.describe('centre, % of width from the left'), y: pct.describe('centre, % of height from the top'), w: z.number().min(0.1).max(12).describe('width, % of image width'), h: z.number().min(0.1).max(12).describe('height, % of image height') })).min(1).max(10) }, edits, async (a, s) => {
      const r = await s.removeSpots(a.spots), n = a.spots.length;
      const out: Content = [{ type: 'text', text: `Removed ${n} spot${n > 1 ? 's' : ''} on the layer "Retouch"${r.made ? ' (new)' : ''}, as one step (undo takes ${n > 1 ? 'all of them' : 'it'} back). Checked over the whole picture: nothing changed more than 3 px outside the spots.${r.unchanged.length ? ` WARNING: no visible change at spot ${r.unchanged.join(', ')}; another layer may cover it.` : ''} Before is on the left, after on the right. Full-resolution files for Ted. Before: ${r.before} After: ${r.after}` }];
      // Side by side at native resolution; together they must fit one response.
      const pair = async (b: [number, number, number, number], quality: number) => {
        const side = Math.min(1000, Math.max(360, Math.round(2.5 * Math.max(b[2] - b[0], b[3] - b[1])))), w = Math.min(r.W, side), h = Math.min(r.H, side);
        const left = Math.round(Math.max(0, Math.min(r.W - w, (b[0] + b[2]) / 2 - w / 2))), top = Math.round(Math.max(0, Math.min(r.H - h, (b[1] + b[3]) / 2 - h / 2)));
        const cut = (f: string) => sharp(f).extract({ left, top, width: w, height: h }).png().toBuffer();
        return sharp({ create: { width: 2 * w + 12, height: h, channels: 3, background: '#fff' } }).composite([{ input: await cut(r.before), left: 0, top: 0 }, { input: await cut(r.after), left: w + 12, top: 0 }]).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer();
      };
      let pics: Buffer[] = []; const size = () => pics.reduce((t, p) => t + (p.length * 4) / 3, 0);
      for (const quality of [90, 80, 65, 50]) { pics = []; for (const b of r.boxes) pics.push(await pair(b, quality)); if (size() <= MAX_IMAGE) break; }
      while (pics.length > 1 && size() > MAX_IMAGE) pics.pop();
      for (const [i, p] of pics.entries()) { writeFileSync(s.nextPreview(`removal-${i + 1}`), p); out.push({ type: 'text', text: `Spot ${i + 1}: before | after` }, { type: 'image', data: p.toString('base64'), mimeType: 'image/jpeg' }); }
      if (pics.length < n) out.push({ type: 'text', text: `Spots ${pics.length + 1} to ${n} did not fit in this answer: check them with preview_region.` });
      return out;
    });

  // ---- Object removal (cloud) ----
  /** Whole image before | after, then the changed area at native resolution (reduced only if it exceeds the answer). */
  async function removalPictures(s: Session, r: Removal): Promise<Content> {
    const before = s.p('before', 'object-before.tif'), after = r.alternatives.find((a) => a.n === r.shown)!.file, { width: W, height: H } = await sharp(before).metadata() as { width: number; height: number };
    const pair = async (cut: { left: number; top: number; width: number; height: number } | null, max: number, quality: number) => {
      const one = async (f: string) => { const i = sharp(f, { limitInputPixels: false }); if (cut) i.extract(cut); return i.resize(max, max, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true }); };
      const [a, b] = [await one(before), await one(after)], w = a.info.width, h = a.info.height;
      return { file: await sharp({ create: { width: 2 * w + 12, height: h, channels: 3, background: '#fff' } }).composite([{ input: a.data, left: 0, top: 0 }, { input: b.data, left: w + 12, top: 0 }]).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer(), w };
    };
    const [x0, y0, x1, y1] = r.bounds, pad = 120, L = Math.max(0, x0 - pad), T = Math.max(0, y0 - pad), Rr = Math.min(W, x1 + pad), Bb = Math.min(H, y1 + pad);
    // The whole area, and one native-resolution piece across the edge of the fill, where a join would show.
    const n = 900, area = { left: L, top: T, width: Rr - L, height: Bb - T }, nw = Math.min(n, W), nh = Math.min(n, H);
    const clamp = (v: number, hi: number) => Math.round(Math.max(0, Math.min(hi, v)));
    const fits = Math.max(area.width, area.height) <= n, edgeX = x1 < W - 2 ? x1 : x0, piece = { left: clamp(edgeX - nw / 2, W - nw), top: clamp((y0 + y1) / 2 - nh / 2, H - nh), width: nw, height: nh };
    let out: Array<{ text: string; file: Buffer }> = [];
    for (const quality of [88, 75, 60, 45]) {
      out = [{ text: 'Whole image: before | after', file: (await pair(null, 900, quality)).file }, { text: `The removal area, ${fits ? 'native resolution' : 'REDUCED to fit'}: before | after`, file: (await pair(area, n, quality)).file }];
      if (!fits) out.push({ text: 'Across the edge of the fill, native resolution: before | after', file: (await pair(piece, n, quality)).file });
      if (out.reduce((t, o) => t + (o.file.length * 4) / 3, 0) <= MAX_IMAGE) break;
    }
    return out.flatMap((o, i) => { writeFileSync(s.nextPreview(`object-${r.shown}-${i + 1}`), o.file); return [{ type: 'text' as const, text: o.text }, { type: 'image' as const, data: o.file.toString('base64'), mimeType: 'image/jpeg' }]; });
  }
  const review = async (s: Session, r: Removal): Promise<Content> => [{ type: 'text', text: `Generated "${r.name}": alternative ${r.shown} of ${r.alternatives.length} is shown. It is on its own layer ("${r.layer}") below the adjustments; nothing under it was changed. Checked over the whole picture, for every alternative: nothing changed more than ${MARGIN} px outside the selection. Before is on the left, after on the right. Check for invented detail, smears, broken lines, repeated texture and a leftover shadow, and say what you see.\nNOT KEPT YET. Show Ted this alternative${r.alternatives.length > 1 ? ' and the others (step "alternative")' : ''}. To keep it, Ted repeats the code: KEEP CODE ${r.code} (it covers alternative ${r.shown} only). Otherwise use step "discard". Nothing else can be edited, saved or delivered until then. Switching, keeping and discarding send nothing to Adobe.\nFull-resolution files for Ted. Before: ${s.p('before', 'object-before.tif')} After: ${r.alternatives.map((a) => a.file).join(' , ')}` }, ...(await removalPictures(s, r))];
  /** For Ted: the original and every alternative, whole and full resolution, in windows on top of each other. */
  const stacked = async (s: Session, r: Removal): Promise<Content> => {
    if (process.env.PB_REMOVAL_PREVIEW === 'off') return []; // tests, except the one that checks this
    const opening = openInPreview([{ label: 'Original', file: s.p('before', 'object-before.tif') }, ...r.alternatives.map((a) => ({ label: `Alternative-${a.n}`, file: a.file }))], s.p('review'), { name: s.s.stem.replace(/__tdg[0-9a-f]+$/, '') });
    // Preview can take 10 to 30 s to load several large pictures; the answer doesn't wait for that. It finishes on its own (openInPreview never throws).
    let t: NodeJS.Timeout; const pv = await Promise.race([opening, new Promise<null>((z) => { t = setTimeout(() => z(null), 5000); })]); clearTimeout(t!);
    if (!pv) opening.then((late) => { if (late.problem) record('generative.jsonl', { session: s.s.name, event: 'preview problem', problem: late.problem }); });
    if (!pv || pv.opened.length) comparing.set(s.s.name, opening);
    return [{ type: 'text', text: !pv || pv.opened.length
      ? `OPENED FOR TED in Preview: the original and ${r.alternatives.length === 1 ? 'the alternative' : `all ${r.alternatives.length} alternatives`}, each filling the screen, on top of each other, BEHIND his browser window. Tell him: click Preview in the Dock to see them; Command-\` flips to the next one, Shift-Command-\` goes back, and the window title says which one he is looking at. Ask which one he prefers. If it is not the one shown now, call step "alternative" with its number to get its own keep code. Don't call compare_before_after for this: it would close these windows. Step "result" opens them again.${!pv ? ' They are still loading and will be in place within about half a minute.' : pv.problem ? ` Note: ${pv.problem}.` : ''}`
      : `Preview could not be opened (${pv!.problem}). Give Ted the file paths above instead.` }];
  };
  tool('remove_object', `Remove a person or a large object with Photoshop's Generative Fill, which invents what was behind it. THIS SENDS PART OF THE PICTURE TO ADOBE'S SERVERS and may use Ted's generative credits. Photoshop phase only. For small marks use remove_spots, which stays on the Mac. Steps, in order:
1. "propose": give a name and either an existing mask, or a polygon (made into that mask). Include the whole object AND its shadow or reflection, with a small margin. For something cut off by the edge of the picture, take the selection right to the edge: points beyond it (below 0 or above 100) are allowed and cut at the edge. Nothing is sent. Check the overlay; adjust the mask with refine_mask or combine_masks and propose again if needed. Then show Ted the selection, tell him what will be sent and that it may use credits, and give him the code.
2. "generate" with the code Ted repeated: sends it, once. Takes about a minute. If the answer says it is still working, call "result".
3. "result": waits for it, shows before and after, and opens the original and all alternatives in Preview for Ted, on top of each other.
4. "alternative" with a number: shows another of the alternatives (nothing is sent).
5. "keep" with the code Ted repeated for the alternative shown, or "discard". Until then nothing else can be edited or delivered.
A failed or unsatisfactory result needs a new proposal and a new approval. Afterwards, undo takes a kept removal back while it is the last step. If DustMagic, remove_spots or reduce_noise are needed too, use them first.`,
    { step: z.enum(['propose', 'generate', 'result', 'alternative', 'keep', 'discard']), name: z.string().regex(/^[\w ]{1,24}$/).optional().describe('propose: what is removed, such as "person at left edge"'), mask: z.string().regex(/^[\w ]{1,30}$/).optional().describe('propose: the mask to use, or the name for the mask made from the polygon'),
      polygon: z.array(z.object({ x: z.number().min(-50).max(150), y: z.number().min(-50).max(150) })).min(3).max(60).optional().describe('propose: outline of the area, % of the image, in order around it'),
      code: z.string().max(12).optional().describe('generate, keep: the code exactly as Ted gave it in this chat'), alternative: z.number().int().min(1).max(4).optional() }, cloud, async (a, s) => {
      if (a.step === 'propose') {
        if (!a.name || !a.mask) throw new Problem('To propose a removal, give a name and a mask (or a polygon and a name for its mask). Nothing was sent.');
        const r = await s.proposeRemoval(a.name, a.mask, a.polygon ?? null), { docId } = await s.currentDoc(), { W, H } = await s.dims(docId), [x0, y0, x1, y1] = r.bounds, f = (v: number, t: number) => (100 * v) / t;
        const near = { x: Math.max(0, f(x0, W) - 4), y: Math.max(0, f(y0, H) - 4), w: 0, h: 0 }; near.w = Math.min(100, f(x1, W) + 4) - near.x; near.h = Math.min(100, f(y1, H) + 4) - near.y;
        const edges = [x0 <= 0 && 'left', y0 <= 0 && 'top', x1 >= W && 'right', y1 >= H && 'bottom'].filter(Boolean);
        return [{ type: 'text', text: `Proposed: remove "${r.name}" (mask "${r.mask}", ${r.coverage.toFixed(1)}% of the picture; x ${x0} to ${x1}, y ${y0} to ${y1} of ${W} × ${H} px${edges.length ? `; reaches the ${edges.join(' and ')} edge` : '; does not reach any edge of the picture'}). NOTHING HAS BEEN SENT.\nCheck the red area: the whole object, its shadow or reflection, nothing Ted wants kept.\nTell Ted, before he approves: Photoshop will send the selected area and the picture around it to Adobe's servers, with Adobe's own Firefly model (no other company's) and no text prompt; this may use generative credits from his Adobe plan, even if he then discards the result; nothing is kept without a second approval.\nUPLOAD CODE: ${r.code}. Ted approves by repeating it ("approve ${r.code}"). It covers this selection only, once; any other edit cancels it. Call waiting_for_ted now.` },
          ...(await overlay(s, r.mask)), ...(await overlay(s, r.mask, near))];
      }
      if (a.step === 'generate') { if (!a.code) throw new Problem('Ted must approve the upload first by repeating the code. Nothing was sent.'); await s.startRemoval(a.code); }
      if (a.step === 'generate' || a.step === 'result') {
        const r = await s.removalResult(40000);
        return r ? [...(await review(s, r)), ...(await stacked(s, r))] : [{ type: 'text', text: 'Still generating or checking. Call remove_object with step "result" now; do not generate again.' }];
      }
      if (a.step === 'alternative') { if (!a.alternative) throw new Problem('Which alternative? Give its number.'); return review(s, await s.pickAlternative(a.alternative)); }
      if (a.step === 'keep') {
        if (!a.code) throw new Problem('Ted must approve this alternative first by repeating its code. Nothing was changed: it still waits for Ted.');
        const r = await s.keepRemoval(a.code); return [{ type: 'text', text: `Kept: "${r.name}", alternative ${r.shown}, on the layer "${r.layer}". Editing can go on. The delivery report and record will say that this picture contains generated content.` }];
      }
      return [{ type: 'text', text: await s.discardRemoval() }];
    });

  // ---- DustMagic ----
  tool('dustmagic_start', 'Hand the image to DustMagic for dust and scratch cleanup (scanned slides; digital photos don\'t need it). interactive (default): Ted cleans in DustMagic and returns. auto: DustMagic cleans automatically. The image sent is the base pixels without adjustment layers. Photoshop phase only.',
    { mode: z.enum(['interactive', 'auto']).default('interactive') }, edits, async (a, s) => [{ type: 'text', text: await s.dustmagicStart(a.mode) }]);
  tool('dustmagic_finish', 'Check whether DustMagic has finished; if it saved a cleaned image, bring it in as the layer "DustMagic Cleaned" (below adjustment layers). Waits up to wait_seconds for DustMagic to close.',
    { wait_seconds: z.number().int().min(0).max(50).default(20) }, edits, async (a, s) => {
      const text = await s.dustmagicFinish(a.wait_seconds);
      return [{ type: 'text', text: `${text}${!s.s.dustmagic && /^DustMagic returned/.test(text) && withTed(s) ? `\nBatch: complete this slide now, before the next one: ${AFTER_DUSTMAGIC}.` : ''}` }];
    });

  // ---- History, outside changes, files ----
  tool('undo', 'Undo the last change: in the RAW phase, the last settings or geometry change (re-rendered); in the Photoshop phase, the last PhotoBridge edit (only if nothing else changed the document since). Returns a preview.', {}, edits, async (_a, s) => {
    const text = s.s.phase === 'raw' ? `Undid "${s.rawUndo()}".` : await s.psUndo();
    return [{ type: 'text', text }, ...(await whole(s, 1600, 'undo', 'After undo.'))];
  });
  tool('adopt_outside_changes', 'If Ted changed the Photoshop document by hand, PhotoBridge refuses to edit until the change is acknowledged. This reports what changed and accepts the document as it now is.', {}, edits, async (_a, s) => [{ type: 'text', text: await s.adoptOutside() }]);
  tool('save_and_export', 'Finish: save the Photoshop working document (if in the Photoshop phase) and export the final full-resolution JPEG (sRGB, quality 12, no masks or channels) into the session\'s out folder; never overwrites. Then verifies the files.', {}, edits, async (_a, s) => {
    const r = await s.saveAndExport();
    return [{ type: 'text', text: `Saved and exported.\n${r.report}` }];
  });
  tool('verify_files', 'Check the session files: the source copy, this picture\'s own original and its existing finished edits unchanged; the latest exports\' size, bit depth, profile, layers and masks; and the JPEG\'s metadata and orientation (photos and slides).', {}, reads, async (_a, s) => {
    const { readdirSync, existsSync } = await import('node:fs');
    const out = s.p('out'); const jpgs = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith('.jpg')).sort() : [];
    return [{ type: 'text', text: await s.verify(jpgs.length ? `${out}/${jpgs[jpgs.length - 1]}` : null, s.s.ps?.path ?? null) }];
  });
  // ---- Delivery to Tedography (pilot) ----
  tool('request_delivery', 'Call this yourself as soon as you consider the picture FINISHED, instead of first asking Ted whether he likes it: he approves the finished picture and its delivery together, once. Saves the PSD, exports the final JPEG, runs every check, compares the JPEG with the flattened document, issues an APPROVAL CODE covering exactly these files, and opens the final before and after in Preview for Ted (no compare_before_after needed). Delivers nothing. Then show Ted the result and the code in one message. If he asks for changes instead, make them (that cancels the code) and call this again.', {}, edits,
    async (_a, s) => {
      const report = await s.requestDelivery(); let shown: Content; const vsJpeg = await measured(s, s.s.pending!.jpg);
      if (away(s)) { // batch: Ted sees it later; nobody gets the code until then
        s.s.pending!.held = true; s.save();
        try { shown = await compare(s, { before: beforeFor(s), long_edge: 1200, open_in_preview: false }); } catch (e) { shown = [{ type: 'text', text: `The comparison could not be made (${(e as Error).message}); it is made again when Ted reviews the picture.` }]; }
        return [...shown, ...vsJpeg, { type: 'text', text: `${report.slice(0, report.indexOf('\nJPEG against'))}\nPrepared and checked. Ted approves it when he is back. Look at the comparison once more: if something should be better, correct it and call request_delivery again; otherwise call batch_next with current "done".` }];
      }
      try { shown = await compare(s, { before: beforeFor(s), long_edge: 1200, open_in_preview: true }); }
      catch (e) { shown = [{ type: 'text', text: `The comparison could not be made (${(e as Error).message}). The approval code below is valid, but Ted must see the picture before he approves: call compare_before_after with open_in_preview true.` }]; }
      return [...shown, ...vsJpeg, { type: 'text', text: report }];
    });
  tool('deliver', 'Place the approved files in Tedography\'s folders (never overwriting anything). Call this ONLY after Ted has approved in this chat by repeating the approval code himself; pass that code. Never call it on your own initiative or with a code Ted did not give. Refused if the code is wrong or anything changed since it was issued. A photo of a batch: also waits for Tedography to import it, checks the import as check_import does and, only if that is verified, opens the next picture for Ted; then follow what it says.',
    { approval_code: z.string().min(4).max(8).describe('The code exactly as Ted repeated it'),
      go_on: z.boolean().default(true).describe('Batches: false only if Ted said that he wants to stop after this picture') }, edits, async (a, s) => {
      const text = await s.deliver(a.approval_code), e = withTed(s);
      if (e?.kind === 'photo') return [{ type: 'text', text: text.replace(/\nNext, for Ted: [\s\S]*$/, '') }]; // afterDelivery goes on from here
      return [{ type: 'text', text: `${text}${e ? `\nBatch: when Ted says that is done, call check_import, then batch_next with current "done" once it is verified. Do not open the next picture before that, unless he asks to go on.` : ''}` }];
    });
  tool('set_aside_session', 'Set the current picture aside to finish later, when Ted chooses that (for example to edit another picture first). The Photoshop document is saved as it is and the settings and history are kept; any approval code is cancelled (a new one is issued after resuming). Refused while DustMagic is open or after an interrupted delivery. Resume it with start_editing.',
    { reason: z.string().max(200).default('').describe('Ted\'s reason, briefly') }, edits, async (a, s) => [{ type: 'text', text: await s.setAside(a.reason) }]);
  tool('close_without_delivery', 'End the session with nothing delivered: no_edit when you and Ted agree the picture needs no editing, cancelled when Ted cancels. Tedography is not touched.',
    { outcome: z.enum(['no_edit', 'cancelled']), reason: z.string().max(300) }, edits, async (a, s) => [{ type: 'text', text: s.closeWithoutDelivery(a.outcome, a.reason) + await s.closeDocument(true) }]);

  tool('log_manual_operation', 'Record something Ted did by hand during the session (for the Stage D count): creative (a judgement only Ted can make) or mechanical (a step PhotoBridge could in principle do).',
    { description: z.string().max(300), kind: z.enum(['creative', 'mechanical']) }, edits, async (a, s) => {
      record('manual.jsonl', { session: s.s.name, ...a, detected: false });
      return [{ type: 'text', text: 'Recorded.' }];
    });
  tool('waiting_for_ted', 'Call this as your LAST tool call before you reply to Ted and wait for him: it marks where your work stops and his starts, so the session time can be split into PhotoBridge processing, your work, and Ted\'s review, DustMagic and manual-edit time. Changes nothing.',
    { kind: z.enum(['approval', 'dustmagic', 'manual_edit', 'question']), about: z.string().max(200) }, reads, async (a, s) => [{ type: 'text', text: `Recorded. Ted's time starts now and ends at your next tool call.${a.kind === 'approval' && !codeCurrent(s) && !s.s.removal && maybeFinal(s) ? ` ${ONE_APPROVAL}` : ''}` }]);
  return server;
}
