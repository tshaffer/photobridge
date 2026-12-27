// Ted adjusts the picture himself in Camera Raw's own window (his request, 26 December 2026): ChatGPT straightens, he corrects the angle
// by eye, and editing goes on from there. The window gets a throwaway copy of the source file, never the session's own, because Camera Raw
// may write into it. Where it saves (found on disposable copies): RAW: the settings file, always. HEIC whose EXIF names a camera maker: into the
// picture, and the settings file is deleted. HEIC that names none, such as a scan (img074, 27 December 2026): the settings file.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { APP } from './guard.ts';
import { unhide } from './quiet.ts';
import { getA, setTop } from './sidecar.ts';

const EXIFTOOL = '/usr/local/bin/exiftool';
/** A copy that takes no extra disk space until something changes it. */
export function throwaway(from: string, dir: string): string {
  mkdirSync(dir, { recursive: true }); const to = path.join(dir, path.basename(from));
  copyFileSync(from, to, constants.COPYFILE_FICLONE); chmodSync(to, 0o644); return to;
}
const finder = (file?: string) => new Promise<void>((res, rej) => execFile('/usr/bin/open', ['-a', APP, ...(file ? [file] : [])], { timeout: 20000 }, (e) => e ? rej(new Error('macOS could not open the picture in Photoshop')) : res()));
export const camera = {
  /** Opens a file as Finder does: the only way found that shows Camera Raw's window (from a script, Photoshop shows a file chooser or no window). */
  open: async (file: string) => { await unhide(); await finder(file); },
  /** The window's buttons do nothing until Photoshop is the front app. macOS doesn't always bring it there with the file, and never while it is hidden. */
  front: async () => { await unhide(); await finder(); }
};

/** A HEIC without real adjustments opens straight into Photoshop, without Camera Raw's window; a crop, or a setting with no effect such as the
 *  sharpening radius, isn't enough. This exposure is, and nobody can see it. It is taken out again afterwards. */
export const WINDOW_MARK = '+0.01';

/** Settings as Camera Raw wrote them, made ready to be a session's settings file: no padding, the namespaces PhotoBridge writes, and the orientation stated. */
export function usable(xmp: string, orientation: number): string {
  const m = xmp.match(/<x:xmpmeta[\s\S]*<\/x:xmpmeta>/); if (!m) throw new Error('Camera Raw left no readable settings');
  let x = m[0] + '\n';
  for (const [p, uri] of [['crs', 'http://ns.adobe.com/camera-raw-settings/1.0/'], ['tiff', 'http://ns.adobe.com/tiff/1.0/']]) if (!x.includes(`xmlns:${p}=`)) x = setTop(x, `xmlns:${p}`, uri!);
  if (getA(x, 'crs:ProcessVersion') === null) throw new Error('Camera Raw left no settings of its own');
  return getA(x, 'tiff:Orientation') === null ? setTop(x, 'tiff:Orientation', String(orientation)) : x;
}
/** Where Camera Raw saved, going by which file it changed: nothing here depends on knowing its rule (above), which another version may not keep. */
export function savedWhere(was: { file: string; xmp: string }, now: { file: string; xmp: string | null }): 'nowhere' | 'beside' | 'inside' {
  if (now.xmp !== null && now.xmp !== was.xmp) return 'beside'; // Camera Raw itself goes by the settings file when there is one
  return now.file !== was.file ? 'inside' : 'nowhere'; // a deleted settings file and an unchanged picture: nothing was saved
}
/** What Camera Raw saved for the throwaway copy. orientation: the one the window was opened with, should the settings file not state it. */
export function savedSettings(file: string, xmp: string, where: 'beside' | 'inside', orientation: number): string {
  if (where === 'beside') return usable(readFileSync(xmp, 'utf-8'), orientation);
  const block = execFileSync(EXIFTOOL, ['-b', '-XMP', file], { encoding: 'utf-8', maxBuffer: 64 << 20 });
  const o = JSON.parse(execFileSync(EXIFTOOL, ['-j', '-n', '-IFD0:Orientation', file], { encoding: 'utf-8' }))[0].Orientation ?? 1;
  return usable(block, o);
}
/** The profile chosen at the top of Camera Raw's Edit panel, or null if the settings name none. */
export const profileOf = (xml: string): string | null => {
  const look = xml.match(/<crs:Look\b[\s\S]*?<\/crs:Look>/)?.[0], name = look?.match(/crs:Name(?:="|>)([^"<]+)/)?.[1];
  return name ?? (getA(xml, 'crs:ConvertToGrayscale') === 'True' ? 'Monochrome' : null);
};
export const acrOf = (file: string) => file.replace(/\.[^./]+$/, '.acr');
export const copyAcr = (from: string, to: string) => { if (existsSync(acrOf(from))) copyFileSync(acrOf(from), acrOf(to)); };

export const FOR_TED = `Camera Raw is open on Ted's screen with the current settings (if he doesn't see it: click Photoshop in the Dock). TELL HIM, in your own words, ONLY the parts of step 1 that fit what he wants to check. If he wants to check everything, or did not say what, give him all of them, briefly:
1. In the Camera Raw window:
   - Angle or crop: click the Crop tool, the second small icon from the top at the far right (or click the picture and press C). Change "Angle" in the panel, or drag just outside a corner of the frame to turn the picture. Drag an edge or corner to change the crop.
   - Brightness and contrast: open "Light" in the panel on the right (exposure, contrast, highlights, shadows, whites, blacks).
   - Color: open "Color" (white balance, vibrance, saturation). The profile is at the top of the panel.
   - Other settings: the sections below them. If the Crop tool is open, the first small icon at the top right (Edit) brings these sections back.
   Say which settings you changed yourself, with their values, so that he knows where to look.
2. Click Done at the bottom right (not Open). If the picture is right as it is, click Cancel.
3. Then tell you he is finished.
He should not press Delete in that window: it marks the picture for the Trash (only a working copy, but his changes would be lost).
Photoshop can do nothing else while the window is open. Now call waiting_for_ted (manual_edit) and wait. When he says he is finished, call adjust_in_camera_raw with step "finished".`;
