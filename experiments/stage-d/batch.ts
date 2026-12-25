// Batches (Ted's request, 25 Dec 2026): several pictures edited while Ted is away, and reviewed when he is back. Only the plan is
// kept here (batch.json in the trials folder); each picture is an ordinary session, and nothing is approved or delivered by a batch.
//   slide:  color -> review (Ted: color, then DustMagic) -> finish -> final (Ted: approval code) -> delivered
//   photo:  finish -> final -> delivered
// ChatGPT does color and finish without Ted. The first slide's color is shown to him before the others are started.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { State } from './session.ts';
import { TRIALS } from './store.ts';

export type Stage = 'color' | 'review' | 'finish' | 'final' | 'problem';
export interface Entry { name: string; kind: 'slide' | 'photo'; session: string | null; stage: Stage; /** Ted has approved the color already (the first slide) */ colorApproved?: boolean; note?: string; /** Ted put it off: not offered again until he next asks what is ready */ later?: boolean }
export interface Batch {
  at: string; pictures: Entry[]; guidance: string[];
  /** The picture batch_next handed out last. away: ChatGPT works on it without Ted. first: the color check that Ted must see. */
  working: { name: string; step: Exclude<Stage, 'problem'>; away: boolean; first?: boolean; at: string } | null;
}
const FILE = path.join(TRIALS, 'batch.json');
export const saveBatch = (b: Batch | null) => writeFileSync(FILE, JSON.stringify(b, null, 1));
const stateFile = (session: string) => path.join(TRIALS, session, 'state.json');
const stateOf = (e: Entry): State | null => { if (!e.session || !existsSync(stateFile(e.session))) return null; try { return JSON.parse(readFileSync(stateFile(e.session), 'utf-8')); } catch { return null; } };
export type Outcome = 'delivered' | 'closed' | 'interrupted delivery' | null;
export const outcome = (e: Entry): Outcome => { const s = stateOf(e); return !s ? null : s.delivering ? 'interrupted delivery' : s.delivered ? 'delivered' : s.closed ? 'closed' : null; };
/** The batch, its stages corrected for anything done to a picture outside the batch (Ted may name any picture at any time). */
export function loadBatch(): Batch | null {
  let b: Batch | null; try { b = JSON.parse(readFileSync(FILE, 'utf-8')); } catch { return null; }
  if (!b) return null;
  for (const e of b.pictures) { const s = stateOf(e); if (!s || outcome(e)) continue;
    if (e.stage === 'final' && !s.pending) e.stage = s.phase === 'raw' && e.kind === 'slide' ? 'review' : 'finish'; // edited since, so to be prepared again
    if (e.stage === 'finish' && e.kind === 'slide' && s.phase === 'raw') e.stage = 'review'; } // returned to RAW: its color and DustMagic are to do again
  return b;
}
const open = (b: Batch, ...stages: Stage[]) => b.pictures.filter((e) => stages.includes(e.stage) && !outcome(e));
export const unfinishedIn = (b: Batch) => open(b, 'color', 'review', 'finish', 'final');
/** What to do next: with Ted, his reviews first (they let the finishing start), then the final approvals. */
export const nextFor = (b: Batch, tedIsHere: boolean): Entry | null => (tedIsHere ? [...open(b, 'review'), ...open(b, 'final')].filter((e) => !e.later) : [...open(b, 'color'), ...open(b, 'finish')])[0] ?? null;
export const awayOn = (session: string): boolean => { const b = loadBatch(), w = b?.working; return !!w?.away && b!.pictures.find((e) => e.name === w.name)?.session === session; };

/** A picture started by name belongs to the batch that lists it. */
export function linkToBatch(name: string, session: string) { const b = loadBatch(), e = b?.pictures.find((x) => x.name === name && !outcome(x)); if (e && e.session !== session) { e.session = session; saveBatch(b); } }

export function describeBatch(b: Batch): string {
  const say: Record<Stage, string> = { color: 'color and crop to do (ChatGPT)', review: 'READY FOR TED: color review, then DustMagic', finish: 'to be finished (ChatGPT)', final: 'READY FOR TED: final approval', problem: 'PROBLEM' };
  const line = (e: Entry) => { const o = outcome(e); return `- ${e.name} (${e.kind}): ${o === 'delivered' ? `delivered (session ${e.session}; check_import after Ted imports or replaces)` : o ?? (e.stage === 'review' && e.colorApproved ? 'READY FOR TED: DustMagic (color approved)' : say[e.stage])}${e.note ? `. Note: ${e.note}` : ''}`; };
  const ted = open(b, 'review', 'final').length, away = open(b, 'color', 'finish').length;
  return `Batch of ${b.pictures.length}, started ${new Date(b.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}:\n${b.pictures.map(line).join('\n')}\n${ted || away ? `${ted} ready for Ted, ${away} for ChatGPT to do without him.` : 'Nothing in it is left to do.'}`;
}

/** Keeps the Mac from sleeping by itself while ChatGPT works through a batch: for half an hour after the latest step, and never
 *  longer than the service runs. The display may still sleep. */
let awake: ChildProcess | null = null;
export function stayAwake(on: boolean) {
  awake?.kill(); awake = null;
  if (on) { awake = spawn('/usr/bin/caffeinate', ['-i', '-t', '1800', '-w', String(process.pid)], { stdio: 'ignore' }); awake.on('error', () => {}); awake.unref(); }
}
