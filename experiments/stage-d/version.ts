// Starting a NEF photo from a version Ted chose in Tedography's Display History (Ted's request, 29 Dec 2026).
//   "<name>-original"             again from the untouched NEF, although PhotoBridge has delivered the photo
//   "<name>-version-<8 hex>"      from that version: the start of the SHA-256 of its JPEG
// Like "revise", the choice is part of the picture's name, not a parameter of its own (sitting.ts, resolve). A version PhotoBridge
// delivered is revised from its own master PSD and settings (revise.ts); any other is a finished JPEG, edited through a HEIC copy
// (flat.ts). The photo stays the same one: the NEF is its original, and the result replaces its display as a new version.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { sha } from './session.ts';
import { knownSessions } from './sitting.ts';

export type Start = { kind: 'original' } | { kind: 'version'; sha: string };
/** The picture's name and the start asked for, or null if the name doesn't ask for one. */
export function chosenStart(want: string): { name: string; start: Start } | null {
  const m = /^(.+)-(?:(original)|version-([0-9a-f]{8,64}))$/.exec(want);
  return m ? { name: m[1]!, start: m[2] ? { kind: 'original' } : { kind: 'version', sha: m[3]! } } : null;
}
/** Tedography's Edit This Version makes these in Active Edits, for Ted's own work in Photoshop. */
export const isVersionCopy = (file: string) => /-version-[0-9a-f]{8}(-\d+)?\.jpg$/i.test(file);

/** Tedography's file of a version, checked against the fingerprint in its name. Throws with the reason. */
export function displayOf(nef: string, wanted: string): string {
  const dir = path.join(path.dirname(nef), '.tedography-display'), stem = `${path.basename(nef, path.extname(nef))}__`.toLowerCase();
  const found = (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.toLowerCase().startsWith(stem) && /^[0-9a-f]{12}\.jpg$/i.test(n.slice(stem.length)) && n.slice(stem.length).toLowerCase().startsWith(wanted.slice(0, 12)));
  if (found.length !== 1) throw new Error(`${found.length ? `${found.length} versions` : 'no version'} of this photo in Tedography's library match${found.length ? '' : 'es'} ${wanted.slice(0, 8)}; expected one`);
  const file = path.join(dir, found[0]!), h = sha(file);
  if (!h.startsWith(found[0]!.slice(stem.length, stem.length + 12).toLowerCase()) || !h.startsWith(wanted)) throw new Error(`the version ${file} has changed since Tedography stored it`);
  return file;
}
/** The JPEG names PhotoBridge has already used for the photo with this original, wherever those files are now. */
export const earlierNames = (original: string): string[] => [...new Set(knownSessions().filter((k) => k.s.delivered && k.s.source === original)
  .flatMap((k) => k.s.delivered!.files.filter((f) => f.role === 'finished JPEG').map((f) => path.basename(f.path))))];
