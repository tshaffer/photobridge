// Notes from Claude Code to ChatGPT, through PhotoBridge, so Ted needn't relay them: mainly Claude Code's independent check of a
// delivered picture. Kept in the session folder, beside (never inside) state.json, so they can be added while the service runs.
// ChatGPT sees them in session_status, check_import, and list_waiting (notes from the last 24 hours). Information only: a note
// cannot start, approve or deliver anything.
//   npx tsx notes.ts <session> "<note>"      add a note
//   npx tsx notes.ts <session>               show the session's notes
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { TRIALS } from './store.ts';

export interface Note { at: string; text: string }
const FILE = 'claude-code-notes.jsonl';
export function notesFor(session: string): Note[] {
  const f = path.join(TRIALS, session, FILE);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf-8').split('\n').filter(Boolean).flatMap((l) => { try { const n = JSON.parse(l); return typeof n.text === 'string' ? [{ at: String(n.at), text: n.text }] : []; } catch { return []; } });
}
export function addNote(session: string, text: string): Note {
  if (!/^[\w-]+$/.test(session) || !existsSync(path.join(TRIALS, session, 'state.json'))) throw new Error(`No session named "${session}".`);
  const t = text.trim(); if (!t) throw new Error('The note is empty.'); if (t.length > 2000) throw new Error('The note is longer than 2000 characters.');
  const n = { at: new Date().toISOString(), text: t }; appendFileSync(path.join(TRIALS, session, FILE), `${JSON.stringify(n)}\n`); return n;
}
/** Notes added within the last `hours`, newest first, with their session. */
export function recentNotes(hours = 24): Array<Note & { session: string }> {
  if (!existsSync(TRIALS)) return [];
  const since = Date.now() - hours * 3600000;
  return readdirSync(TRIALS).flatMap((s) => notesFor(s).filter((n) => Date.parse(n.at) >= since).map((n) => ({ ...n, session: s }))).sort((a, b) => b.at.localeCompare(a.at));
}
export const describeNotes = (ns: Array<Note & { session?: string }>) => ns.map((n) => `- ${new Date(n.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}${n.session ? ` (${n.session})` : ''}: ${n.text}`).join('\n');

if (import.meta.main) {
  const [session, ...rest] = process.argv.slice(2);
  if (!session) { console.error('usage: npx tsx notes.ts <session> ["<note>"]'); process.exit(1); }
  if (rest.length) { const n = addNote(session, rest.join(' ')); console.log(`Note added to ${session} at ${n.at}. ChatGPT sees it in session_status, check_import and list_waiting.`); }
  else console.log(describeNotes(notesFor(session)) || 'No notes.');
}
