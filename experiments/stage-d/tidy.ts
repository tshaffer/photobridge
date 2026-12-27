// Clears a finished session's large working files from the Mac (Ted's request, 27 Dec 2026: about 500 MB a picture). Called only
// by check_import, and only right after it has VERIFIED the import: the delivered files on ShMedia and the picture in Tedography
// have just been read back and match, and the original is unchanged. Deletes only image files, only in the session's own working
// folders. Kept: state.json, settings (.xmp, .acr), records, previews/, original/ (the exact copy of a JPEG or TIFF), hand/ (may
// hold Ted's change after a failure), and any Photoshop file that is not exactly the delivered one.
import { existsSync, lstatSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { sha, type Session } from './session.ts';
import { record, rows, TRIALS } from './store.ts';

const FOLDERS = ['work', 'before', 'dustmagic', 'out', 'review'];
const IMAGES = /\.(psd|psb|tiff?|arw|nef|heic|heif|jpe?g|png|bin)$/i, LAYERED = /\.ps[db]$/i;
export interface Tidied { at: string; files: number; bytes: number; kept: string[] }

/** Returns what to tell ChatGPT. Never throws: the import check stands whatever happens here. */
export async function tidy(x: Session): Promise<string> {
  try { return await x.exclusive('clearing working files', async () => clear(x)); }
  catch (e) { return `Working files: not cleared this time (${(e as Error).message}). Nothing is wrong with the picture.`; }
}

function clear(x: Session): string {
  const s = x.s, dir = path.dirname(x.file);
  if (!s.delivered || s.delivering || s.hand || s.dustmagic || s.removal) return 'Working files: not cleared, because the session is not finished.';
  if (path.resolve(s.dir) !== path.resolve(dir) || path.dirname(path.resolve(dir)) !== path.resolve(TRIALS)) return `Working files: not cleared, because ${s.dir} is not this session's folder.`;
  // The master PSD's fingerprint, only if it is still there under it: the one Photoshop file that may go.
  const master = s.delivered.files.find((f) => f.role === 'master PSD'), safe = master && existsSync(master.path) && statSync(master.path).size === master.size && sha(master.path) === master.sha ? master.sha : null;
  const open = rows('fixes.jsonl').filter((r) => r.session === s.name && /^document (left open|closed)$/.test(r.event)).at(-1)?.event === 'document left open';
  const kept: string[] = [], failed: string[] = []; let files = 0, bytes = 0;
  for (const folder of FOLDERS) {
    const d = path.join(dir, folder);
    if (!existsSync(d) || !lstatSync(d).isDirectory()) continue;
    for (const n of readdirSync(d)) {
      const f = path.join(d, n), st = lstatSync(f);
      if (!st.isFile() || !IMAGES.test(n)) continue;
      if (LAYERED.test(n) && (open || !safe || sha(f) !== safe)) { kept.push(`${folder}/${n}`); continue; }
      try { unlinkSync(f); files++; bytes += st.size; } catch { failed.push(`${folder}/${n}`); }
    }
  }
  if (files) {
    s.tidied = { at: new Date().toISOString(), files: (s.tidied?.files ?? 0) + files, bytes: (s.tidied?.bytes ?? 0) + bytes, kept }; x.save();
    record('sessions.jsonl', { session: s.name, event: 'working files cleared', files, bytes, kept, failed });
  }
  const why = open ? 'it was left open in Photoshop' : 'no identical copy is with the delivered files';
  return [files ? `Working files: PhotoBridge cleared ${files} of its own files from the Mac (${Math.round(bytes / 1e6)} MB). The finished files are on ShMedia.` : s.tidied ? 'Working files: already cleared.' : 'Working files: nothing to clear.',
    ...(kept.length ? [`Kept: ${kept.join(', ')} (${why}).`] : []), ...(failed.length ? [`Could not delete: ${failed.join(', ')}.`] : [])].join(' ');
}
