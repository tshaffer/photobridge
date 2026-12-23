// Guarded Photoshop commands (Stage D, experimental).
//
// E5 showed that a command which times out is not cancelled: Photoshop runs it later. So every edit carries
// its own safeguards, checked inside Photoshop immediately before it changes anything:
//   - identity: Photoshop 2027 itself, the target document's ID and, once saved, its file path;
//   - expected state: the name of the document's current history state, as PhotoBridge last saw it;
//   - expiry: an absolute time after which the command refuses to run;
//   - a unique operation ID, which names the single history step the edit creates.
// Only one edit may be outstanding. After a timeout, editing is blocked until a later read proves what happened:
// Apple events to Photoshop are handled in order, so once a read sent after the edit is answered, the edit has
// either run (its named step exists) or refused (it expired or found a different state).
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { inSight, outOfSight } from './quiet.ts';
import { record } from './store.ts';

export const APP = '/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app';

const PRELUDE = `
function J(v){ if(v===null||v===undefined) return 'null'; var t=typeof v;
 if(t==='number'||t==='boolean') return String(v); if(t==='string') return '"'+v.replace(/\\\\/g,'\\\\\\\\').replace(/"/g,'\\\\"').replace(/\\n/g,'\\\\n').replace(/\\r/g,'')+'"';
 if(v instanceof Array){ var a=[]; for(var i=0;i<v.length;i++) a.push(J(v[i])); return '['+a.join(',')+']'; }
 var o=[]; for(var k in v) if(v.hasOwnProperty(k)) o.push(J(k)+':'+J(v[k])); return '{'+o.join(',')+'}'; }
function docById(id){ for(var i=0;i<app.documents.length;i++) if(app.documents[i].id===id) return app.documents[i]; return null; }
// While Photoshop is hidden (quiet.ts), closing a document leaves none active, and even reading app.activeDocument then fails; setting it works.
function makeActive(d){ var a = null; try { a = app.activeDocument; } catch(e) {} if (a !== d) app.activeDocument = d; }
function docPath(d){ try { return d.fullName.fsName; } catch(e) { return null; } }
// app.open ends by reading the active document. While Photoshop is hidden there may be none, and it then fails although the file has opened.
// So after an error, look for a document that was not open before and has exactly this file. Any other failure is passed on.
function pbOpen(f, o){ var had = {}, i; for (i = 0; i < app.documents.length; i++) had[app.documents[i].id] = true;
  try { var r = o ? app.open(f, o) : app.open(f); makeActive(r); return r; } catch (e) { for (i = 0; i < app.documents.length; i++) { var x = app.documents[i]; if (!had[x.id] && docPath(x) === f.fsName) { app.activeDocument = x; return x; } } throw e; } }
// Only versions PhotoBridge has been tested on. After a Photoshop update, rerun the tests before adding the new one.
function isPs2027(){ return /^28\\.[01]\\./.test(app.version) && app.path.fsName.indexOf('Adobe Photoshop 2027') >= 0; }
function histNames(d){ var a=[]; for(var i=0;i<d.historyStates.length;i++) a.push(d.historyStates[i].name); return a; }
var s = function(x){ return stringIDToTypeID(x); }, c = function(x){ return charIDToTypeID(x); };
// Channels through Action Manager: the document object's channels get slower with every mask (about 2 s to list 20, against 1 ms here).
function chanNames(d){ var r = new ActionReference(); r.putProperty(s('property'), s('numberOfChannels')); r.putIdentifier(s('document'), d.id); var n = executeActionGet(r).getInteger(s('numberOfChannels')), a = [];
  for (var i = 1; i <= n; i++) { var q = new ActionReference(); q.putProperty(s('property'), s('channelName')); q.putIndex(s('channel'), i); q.putIdentifier(s('document'), d.id); a.push(executeActionGet(q).getString(s('channelName'))); } return a; }
function nColor(d){ return d.mode === DocumentMode.RGB ? 3 : d.componentChannels.length; }
/** A mask (never a colour channel) by its exact name, or null. */
function chanByName(d, n){ var a = chanNames(d); for (var i = nColor(d); i < a.length; i++) if (a[i] === n) return d.channels[i]; return null; }
/** Remove every mask from a duplicate that is about to be exported. d must be the active document. */
function dropMasks(d){ makeActive(d); for (var i = chanNames(d).length; i > nColor(d); i--) { var x = new ActionDescriptor(), r = new ActionReference(); r.putIndex(s('channel'), i); x.putReference(s('null'), r); executeAction(s('delete'), x, DialogModes.NO); }
  if (chanNames(d).length !== nColor(d)) throw new Error('masks could not be removed from the export copy'); }
var PB_D = null, PB_R = {}, PB_BODY = null;
function pbRun(){ PB_BODY(PB_D, PB_R); }
function main(){ %BODY% }
var __r; try { __r = main(); } catch(e) { __r = J({status: 'error', error: String(e), line: e.line}); } __r;
`;

type Raw = { ok: true; out: string } | { ok: false; timedOut: boolean; err: string };
function osa(js: string, timeoutSec: number): Promise<Raw> {
  const script = `on run argv\n with timeout of ${timeoutSec} seconds\n  tell application "${APP}" to do javascript (item 1 of argv)\n end timeout\nend run`;
  return outOfSight(() => new Promise<Raw>((resolve) => execFile('/usr/bin/osascript', ['-e', script, PRELUDE.replace('%BODY%', js)], { timeout: (timeoutSec + 20) * 1000, maxBuffer: 64 << 20 },
    (err, stdout, stderr) => resolve(err ? { ok: false, timedOut: /-1712|timed out/i.test(stderr + err.message), err: (stderr || err.message).slice(-300) } : { ok: true, out: stdout.trim() }))));
}
export const q = (v: unknown) => JSON.stringify(v);

export class Busy extends Error {}
export class Blocked extends Error {}
export class Refused extends Error {}

export interface DocState { id: number; path: string | null; state: string; history: string[]; layers: string[]; hidden: string[]; stateIndex: number; channels: string[]; width: number; height: number; bits: string; profile: string | null }
const DOC_STATE = `function docState(d){ makeActive(d); var L=[]; for(var i=0;i<d.layers.length;i++) L.push(d.layers[i].name); var C=chanNames(d).slice(nColor(d));
  var H=[]; (function hid(c){ for(var i=0;i<c.length;i++){ var l=c[i]; if(!l.visible) H.push(l.name); else if(l.typename==='LayerSet') hid(l.layers); } })(d.layers);
  var hs=d.historyStates, a=d.activeHistoryState, si=-1; for(var i=0;i<hs.length;i++) if(hs[i]==a) si=i;
  var p=null; try{p=d.colorProfileName;}catch(e){} return {id:d.id, path:docPath(d), state:d.activeHistoryState.name, stateIndex:si, history:histNames(d), layers:L, hidden:H, channels:C, width:d.width.as('px'), height:d.height.as('px'), bits:String(d.bitsPerChannel), profile:p}; }`;

export interface EditSpec<T> { docId: number; docPath: string | null; expectedState: string; /** position of expectedState in the history; names can repeat */ expectedIndex?: number; label: string; body: string; timeoutSec?: number; verify?: (s: DocState, r: T) => string | null; testHookBeforeSend?: () => Promise<void> }

export interface Outstanding { opId: string; step: string; docId: number; expiresAt: number; label: string; sentAt: number }

export class Guard {
  outstanding: Outstanding | null = null;   // an edit whose outcome is not yet established
  busyEdit = false;                          // an edit is in flight right now
  private seq = 0;

  /** A read: no mutation. Fails with Busy if Photoshop does not answer within the limit. */
  async read<T = any>(body: string, timeoutSec = 30): Promise<T> {
    const r = await osa(`if (!isPs2027()) return J({status:'error', error:'Photoshop '+app.version+' at '+app.path.fsName+' is not a version PhotoBridge has been tested on (Photoshop 2027, 28.0 or 28.1). Nothing was changed. Ted or Claude Code needs to look at this'}); ${DOC_STATE} ${body}`, timeoutSec);
    if (!r.ok) { if (r.timedOut) throw new Busy('Photoshop did not answer (busy: a dialog, Camera Raw window or long operation may be open).'); throw new Error(r.err); }
    let v: any; try { v = JSON.parse(r.out); } catch { throw new Busy(`Photoshop returned no usable answer (${r.out.slice(0, 60) || 'empty'}); treating it as busy.`); }
    if (v && v.status === 'error') throw new Error(`Photoshop: ${v.error}`);
    return v as T;
  }

  /** A short read-only probe. Returns the document's state, or throws Busy. */
  probe(docId: number | null, timeoutSec = 5): Promise<{ docs: number; doc: DocState | null }> {
    return this.read(`var d = ${docId === null ? 'null' : `docById(${docId})`}; return J({docs: app.documents.length, doc: d ? docState(d) : null});`, timeoutSec);
  }

  /** Establish the outcome of a timed-out edit. Leaves `outstanding` set if Photoshop still does not answer. */
  async reconcile(): Promise<{ applied: boolean } | null> {
    const o = this.outstanding; if (!o) return null;
    const deadline = Math.max(o.expiresAt + 5000, Date.now() + 15000);
    while (Date.now() < deadline) {
      try {
        const p = await this.probe(o.docId, 5);
        const applied = !!p.doc && p.doc.history.includes(o.step);
        record('guard.jsonl', { event: 'reconciled', opId: o.opId, applied, state: p.doc?.state });
        this.outstanding = null;
        return { applied };
      } catch (e) { if (!(e instanceof Busy)) throw e; }
    }
    record('guard.jsonl', { event: 'still unknown', opId: o.opId });
    return null;
  }

  /**
   * One guarded edit. `body` is ExtendScript run as function(d, R): d is the target document, R collects results.
   * It becomes one history step named after the operation. Returns the step name and R.
   */
  async edit<T = any>(o: EditSpec<T>): Promise<{ step: string; result: T; state: DocState; ms: number }> {
    if (this.busyEdit) throw new Blocked('Another edit is still in progress.');
    this.busyEdit = true;
    try { return await this.editLocked<T>(o); } finally { this.busyEdit = false; }
  }

  private async editLocked<T>(o: EditSpec<T>): Promise<{ step: string; result: T; state: DocState; ms: number }> {
    if (this.outstanding) {
      const r = await this.reconcile();
      if (!r) throw new Blocked(`The previous edit ("${this.outstanding!.label}") timed out and Photoshop has not yet answered, so its outcome is unknown. Editing is blocked until it is established. Try again shortly, or check Photoshop for an open dialog.`);
      throw new Blocked(`The previous edit ("${this.outstanding?.label ?? 'last'}") timed out; it has now been established as ${r.applied ? 'APPLIED' : 'NOT applied'}. Check session status before editing again.`);
    }
    // Pre-edit probe: Photoshop answers, document is the expected one, in the expected state.
    const p = await this.probe(o.docId, 20); // large documents can take a few seconds to answer when memory is short
    if (!p.doc) throw new Refused('The working document is not open in Photoshop.');
    if (o.docPath && p.doc.path !== o.docPath) throw new Refused(`The document's file is not the session's working file (${p.doc.path}).`);
    if (p.doc.state !== o.expectedState) throw new Refused(`The document has changed outside PhotoBridge (its current step is "${p.doc.state}", expected "${o.expectedState}"). Nothing was changed.`);
    if (o.expectedIndex !== undefined && p.doc.stateIndex !== o.expectedIndex) throw new Refused(`Photoshop is on a different history step (step ${p.doc.stateIndex + 1} of ${p.doc.history.length}, expected step ${o.expectedIndex + 1}, both named "${p.doc.state}"). Ted may be comparing by going back in history: ask him to click the last step in the History panel. Nothing was changed.`);

    const timeoutSec = o.timeoutSec ?? 45;
    const opId = `${++this.seq}-${randomBytes(3).toString('hex')}`;
    const step = `PB ${opId} ${o.label}`.slice(0, 60);
    const expiresAt = Date.now() + (timeoutSec - 3) * 1000;
    const js = `${DOC_STATE}
      var EXP = ${expiresAt};
      if (new Date().getTime() > EXP) return J({status:'expired'});
      var d = docById(${o.docId}); if (!d) return J({status:'refused', reason:'document not open'});
      ${o.docPath ? `if (docPath(d) !== ${q(o.docPath)}) return J({status:'refused', reason:'document identity', path: docPath(d)});` : ''}
      app.activeDocument = d;
      if (d.activeHistoryState.name !== ${q(o.expectedState)}) return J({status:'refused', reason:'state', state: d.activeHistoryState.name});
      ${o.expectedIndex !== undefined ? `var hs0=d.historyStates, a0=d.activeHistoryState, si0=-1; for(var i=0;i<hs0.length;i++) if(hs0[i]==a0) si0=i; if (si0 !== ${o.expectedIndex}) return J({status:'refused', reason:'state', state: d.activeHistoryState.name});` : ''}
      if (new Date().getTime() > EXP) return J({status:'expired'});
      PB_D = d; PB_R = {}; PB_BODY = function(d, R){ ${o.body} };
      var err = null; try { d.suspendHistory(${q(step)}, 'pbRun()'); } catch (e) { err = String(e) + (e.line ? ' (line ' + e.line + ')' : ''); }
      var after = d.activeHistoryState.name;
      if (err) { var rev = false; if (after === ${q(step)}) { d.activeHistoryState = d.historyStates[d.historyStates.length - 2]; rev = true; }
        return J({status:'failed', error: err, reverted: rev, state: docState(d)}); }
      if (after !== ${q(step)}) return J({status:'nochange', state: docState(d)});
      return J({status:'applied', result: PB_R, state: docState(d)});`;
    if (o.testHookBeforeSend) await o.testHookBeforeSend();
    const t0 = performance.now();
    this.outstanding = { opId, step, docId: o.docId, expiresAt, label: o.label, sentAt: Date.now() };
    let r: Raw;
    r = await osa(js, timeoutSec);
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) {
      record('guard.jsonl', { event: 'edit timeout or error', opId, label: o.label, ms, timedOut: r.timedOut, err: r.err.slice(-120) });
      const rec = await this.reconcile();
      if (!rec) throw new Blocked(`"${o.label}" did not finish in time and Photoshop is not answering. Its outcome is unknown; editing is blocked until it is established.`);
      throw new Refused(`"${o.label}" did not finish in time. It has been established as ${rec.applied ? 'APPLIED (late)' : 'NOT applied'}. Check the session before continuing.`);
    }
    this.outstanding = null;
    let v: any; try { v = JSON.parse(r.out); } catch { throw new Refused(`Photoshop gave no usable answer for "${o.label}"; nothing is assumed. (${r.out.slice(0, 60)})`); }
    record('guard.jsonl', { event: 'edit', opId, label: o.label, status: v.status, ms, reason: v.reason ?? v.error });
    if (v.status === 'expired') throw new Refused(`"${o.label}" expired before Photoshop could run it. Nothing was changed.`);
    if (v.status === 'refused') throw new Refused(`"${o.label}" was refused inside Photoshop (${v.reason}). Nothing was changed.`);
    if (v.status === 'failed') throw new Refused(`"${o.label}" failed: ${v.error}. ${v.reverted ? 'The partial change was undone.' : ''}`);
    if (v.status === 'nochange') throw new Refused(`"${o.label}" made no change.`);
    if (v.status !== 'applied') throw new Refused(`"${o.label}": unexpected answer ${r.out.slice(0, 80)}`);
    // Post-operation verification, by a separate read.
    const after = await this.probe(o.docId, 30);
    if (!after.doc || after.doc.state !== step) throw new Refused(`"${o.label}" reported success but the document's current step is "${after.doc?.state}". Check the session.`);
    const problem = o.verify?.(after.doc, v.result);
    if (problem) throw new Refused(`"${o.label}" applied, but verification failed: ${problem}`);
    return { step, result: v.result as T, state: after.doc, ms };
  }

  /** An act that opens the document to work on. If Photoshop has nothing open, it is shown (behind Ted's windows) while that happens; see inSight. */
  async open<T = any>(label: string, body: string, timeoutSec = 60): Promise<T> {
    const none = await this.read<number>('return J(app.documents.length);', 30) === 0;
    return none ? inSight(() => this.act<T>(label, body, timeoutSec)) : this.act<T>(label, body, timeoutSec);
  }

  /** An operation that opens or exports (no change to the working document), still with an expiry so it cannot run late. */
  async act<T = any>(label: string, body: string, timeoutSec = 60): Promise<T> {
    if (this.busyEdit) throw new Blocked('An edit is in progress.');
    if (this.outstanding && !(await this.reconcile())) throw new Blocked('A previous edit is still unresolved.');
    const expiresAt = Date.now() + (timeoutSec - 3) * 1000;
    const r = await osa(`if (!isPs2027()) return J({status:'error', error:'Photoshop '+app.version+' at '+app.path.fsName+' is not a version PhotoBridge has been tested on (Photoshop 2027, 28.0 or 28.1). Nothing was changed. Ted or Claude Code needs to look at this'}); ${DOC_STATE}
      var EXP = ${expiresAt}; function live(){ if (new Date().getTime() > EXP) throw new Error('expired'); }
      live(); ${body}`, timeoutSec);
    if (!r.ok) { record('guard.jsonl', { event: 'act timeout or error', label, timedOut: r.timedOut }); throw r.timedOut ? new Busy(`"${label}" did not finish in time; Photoshop may be busy.`) : new Error(r.err); }
    const v = JSON.parse(r.out);
    if (v && v.status === 'error') throw new Error(`"${label}": ${v.error}`);
    return v as T;
  }
}
