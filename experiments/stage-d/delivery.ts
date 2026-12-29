// Pilot step 3: where Tedography's folders are, and how finished files are placed in them. A file is copied into a hidden
// ".photobridge-partial" folder at its destination (Tedography and SlideScan ignore folders starting with "."), checked, then
// moved into place. ShMedia is exFAT, which has no hard links, so the final name is first claimed by creating it exclusively
// (fails if the name exists, so nothing is ever overwritten); the checked copy is then renamed onto that empty placeholder.
// A half-written file is never visible under the final name: at most an empty placeholder, for the instant before the rename.
import { closeSync, copyFileSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sha } from './session.ts';

/** Tedography's library root. Tests point it at a disposable tree laid out the same way. */
export const tedRoot = () => process.env.PB_TEDOGRAPHY_ROOT ?? '/Volumes/ShMedia/Tedography';
export const roots = () => {
  const t = tedRoot();
  return { scans: path.join(t, 'Slides/Scans'), handEdits: path.join(t, 'Slides/Hand Edits'), media: path.join(t, 'Media'),
    activeEdits: path.join(t, 'Edit/Active Edits'), returned: path.join(t, 'Edit/Exported TIFFs'), masters: path.join(t, 'PhotoBridge Masters'),
    manifest: path.join(t, 'Edit/manifest.json') }; // Tedography keeps it in the edit folder, beside Active Edits
};
export const PARTIAL = '.photobridge-partial';

export interface Placed { role: string; path: string; sha: string; size: number }

/** Copies src into dir under name, never replacing anything. Returns the placed file, read back and checked. */
export function place(role: string, src: string, dir: string, name: string): Placed {
  if (!existsSync(dir)) throw new Error(`the destination folder ${dir} does not exist (is the drive connected?)`);
  const want = sha(src), tmpDir = path.join(dir, PARTIAL), tmp = path.join(tmpDir, `${process.pid}-${Date.now()}-${name}`), dest = path.join(dir, name);
  mkdirSync(tmpDir, { recursive: true });
  try {
    copyFileSync(src, tmp);
    if (sha(tmp) !== want) throw new Error(`the copy of ${path.basename(src)} did not match after writing`);
    claimAndMove(tmp, dest);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
    try { if (!readdirSync(tmpDir).length) rmdirSync(tmpDir); } catch { /* left for the next delivery */ }
  }
  const got = sha(dest);
  if (got !== want) throw new Error(`${dest} did not match its source when read back`);
  return { role, path: dest, sha: got, size: statSync(dest).size };
}

/** Creates dest exclusively (EEXIST if the name is taken: nothing is replaced), then renames tmp onto that empty placeholder.
 *  If anything goes wrong after the claim, the placeholder is removed if it is still empty and still ours. */
function claimAndMove(tmp: string, dest: string) {
  const fd = openSync(dest, 'wx'); const mine = fstatSync(fd); closeSync(fd);
  try {
    const now = statSync(dest);
    if (now.size !== 0 || now.ino !== mine.ino) throw new Error(`${dest} changed between being claimed and being written`);
    renameSync(tmp, dest);
  } catch (e) {
    try { const now = statSync(dest); if (now.size === 0 && now.ino === mine.ino) unlinkSync(dest); }
    catch { (e as Error).message += `. An empty placeholder ${dest} may have been left`; (e as Error & { leftBehind?: string }).leftBehind = dest; }
    throw e;
  }
}

/** Writes text to a new file, the same way. */
export function placeText(role: string, text: string, dir: string, name: string): Placed {
  const tmpDir = path.join(dir, PARTIAL); mkdirSync(tmpDir, { recursive: true });
  const src = path.join(tmpDir, `src-${process.pid}-${Date.now()}-${name}`);
  writeFileSync(src, text);
  try { return place(role, src, dir, name); } finally { if (existsSync(src)) unlinkSync(src); try { if (!readdirSync(tmpDir).length) rmdirSync(tmpDir); } catch { /* ignore */ } }
}

/** Replaces an existing file only if it is still exactly the one fingerprinted (decision S2: SlideScan's working sidecar).
 *  Returns null, and changes nothing, if it is missing or anything else changed it. */
export function replaceIfUnchanged(role: string, file: string, expectSha: string, text: string): Placed | null {
  if (!existsSync(file) || sha(file) !== expectSha) return null;
  const tmpDir = path.join(path.dirname(file), PARTIAL), tmp = path.join(tmpDir, `${process.pid}-${Date.now()}-${path.basename(file)}`);
  mkdirSync(tmpDir, { recursive: true });
  try {
    writeFileSync(tmp, text);
    if (sha(file) !== expectSha) return null; // changed while writing
    renameSync(tmp, file);
  } finally { if (existsSync(tmp)) unlinkSync(tmp); try { if (!readdirSync(tmpDir).length) rmdirSync(tmpDir); } catch { /* ignore */ } }
  return { role, path: file, sha: sha(file), size: statSync(file).size };
}

/** The first name of the series not taken: name(1), name(2), … */
export function freeName(dir: string, name: (n: number) => string): string {
  for (let n = 1; n < 1000; n++) { const f = name(n); if (!existsSync(path.join(dir, f))) return f; }
  throw new Error(`no free name in ${dir}`);
}
/** Finished JPEGs of a photo still waiting in Exported TIFFs, whoever made them: Import would take them for the same photo. */
export const waitingReturns = (working: string): string[] => { const d = roots().returned, w = working.toLowerCase();
  return existsSync(d) ? readdirSync(d).filter((n) => { const l = n.toLowerCase(); return l.startsWith(w) && !/[a-z0-9]/.test(l.charAt(w.length)) && /_edited.*\.jpe?g$/.test(l.slice(w.length)); }).sort() : []; };
/** Delivery names. Slides: <slide>-PhotoBridge-v1.jpg and <slide>-PhotoBridge.psd (then -v2…).
 *  Photos: <working name>_edited_photobridge.jpg (then _v2…); the Edit Queue matches it to the photo by the part before "_edited". */
export const names = {
  slideJpg: (stem: string) => (n: number) => `${stem}-PhotoBridge-v${n}.jpg`,
  slidePsd: (stem: string) => (n: number) => `${stem}-PhotoBridge${n > 1 ? `-v${n}` : ''}.psd`,
  photoJpg: (working: string) => (n: number) => `${working}_edited_photobridge${n > 1 ? `_v${n}` : ''}.jpg`,
};
