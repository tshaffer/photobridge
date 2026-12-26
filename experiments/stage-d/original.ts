// Which library file is the original of a photo exported from Tedography's Edit Queue. Shared by list_waiting (sitting.ts), start.ts and setup.ts.
//
// The export is normally identical to its original. But Lightroom writes its settings into the working copy itself (JPEG, TIFF, HEIC), and
// Tedography's Export, by design, never replaces a working copy that is already there. Such a copy holds the same picture with other metadata.
// It then only identifies the original: the session starts from the untouched original, and all fingerprints are the original's.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { sha } from './session.ts';

const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', cache = new Map<string, string | null>();
/** SHA-256 of the stored picture data alone, without metadata (exiftool). Null if it can't be read. */
export function pictureSha(file: string): string | null {
  const st = statSync(file), key = `${file}|${st.size}|${st.mtimeMs}|${st.ctimeMs}`;
  if (!cache.has(key)) {
    let h = ''; try { h = execFileSync('/usr/local/bin/exiftool', ['-api', 'ImageHashType=SHA256', '-s3', '-ImageDataHash', file], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* unreadable: not proof of anything */ }
    cache.set(key, /^[0-9a-f]{64}$/.test(h) && h !== EMPTY ? h : null);
  }
  return cache.get(key)!;
}
/** The same picture although the files differ. Not for NEF, which Lightroom never writes to: there only an identical file counts. */
export const samePicture = (a: string, b: string): boolean => { if (![a, b].every((f) => /\.(hei[cf]|jpe?g|tiff?)$/i.test(f))) return false; const p = pictureSha(a); return p !== null && p === pictureSha(b); };

/** The library files (of those with the original's name) that are the export's original: identical ones or, only if there are none,
 *  those holding the same picture. A deleted photo in Trash never counts as the latter. The caller needs exactly one. */
export function originalsOf(exported: string, named: string[], media: string): { files: string[]; rewritten: boolean } {
  const size = statSync(exported).size; let h: string | null = null;
  const same = named.filter((f) => statSync(f).size === size && sha(f) === (h ??= sha(exported)));
  if (same.length) return { files: same, rewritten: false };
  const trash = `${media.replace(/\/+$/, '')}/Trash/`;
  return { files: named.filter((f) => !f.startsWith(trash) && samePicture(exported, f)), rewritten: true };
}
