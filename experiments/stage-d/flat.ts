// JPEG and TIFF photographs. Camera Raw applies PhotoBridge's settings file to RAW and HEIC files but ignores it for JPEG and TIFF
// (and PNG and JPEG XL), so these are edited through a HEIC copy made for the session. Found on disposable copies, 2026-12-24 and 26:
//  - macOS's sips keeps the color profile, dates, location and orientation, and full color detail (4:4:4);
//  - an 8-bit picture becomes 8-bit HEIC and a 16-bit TIFF 10-bit HEIC, about 0.7 of 255 from the original on average, like a very
//    high quality JPEG.
// The copy is compared with the original, decoded by other software, before the session starts. The original itself stays the
// source of the metadata, and is what every later check looks at.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export const isFlat = (file: string) => /\.(jpe?g|tiff?)$/i.test(file);
/** JPEG or TIFF, for messages. */
export const flatKind = (file: string) => /\.tiff?$/i.test(file) ? 'TIFF' : 'JPEG';
const SRGB = '/System/Library/ColorSync/Profiles/sRGB Profile.icc';
const run = (cmd: string, args: string[]) => new Promise<void>((res, rej) => execFile(cmd, args, { timeout: 120000 }, (e, _o, err) => e ? rej(new Error((err || e.message).trim().slice(0, 200))) : res()));

/** Why this file can't be edited, or null. Quick: used for everything that is waiting. */
export function flatProblem(file: string): string | null {
  const name = path.basename(file);
  let e: any; try { e = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-FileType', '-ColorSpaceData', '-ColorComponents', '-SamplesPerPixel', '-PhotometricInterpretation', '-BitsPerSample', '-PageCount', '-ImageWidth', '-ImageHeight', file], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }))[0]; } catch { return `${name} could not be read.`; }
  if (e.FileType !== flatKind(file)) return `${name} is ${e.FileType ? `a ${e.FileType} file` : 'an unknown kind of file'}, not a ${flatKind(file)}, whatever its name says.`;
  if (!e.ImageWidth || !e.ImageHeight) return `${name}: its size could not be read.`;
  if (/CMYK/.test(e.ColorSpaceData ?? '') || e.ColorComponents === 4 || (e.FileType === 'TIFF' && ![undefined, 0, 1, 2, 3, 6].includes(e.PhotometricInterpretation))) return `${name} is not an RGB or black-and-white picture (it may be CMYK, for printing), which PhotoBridge doesn't support.`;
  if (e.PageCount > 1) return `${name} holds ${e.PageCount} pictures (a multi-page TIFF); PhotoBridge edits one.`;
  if (Math.max(...String(e.BitsPerSample ?? 8).split(/\s+/).map(Number)) > 16) return `${name} has more than 16 bits per channel, which PhotoBridge doesn't support.`;
  return null;
}

const open = (f: string) => sharp(f, { limitInputPixels: false, unlimited: true }); // unlimited: Photoshop keeps its layers in a very large TIFF field
interface Pixels { d: Buffer; w: number; h: number; c: number }
const pixels = async (f: string): Promise<Pixels> => { const { data, info } = await open(f).rotate().removeAlpha().toColourspace('srgb').raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height, c: info.channels }; };
/** Difference of two pictures: the average, and the share of values more than 12 of 255 apart (%). */
function compare(a: Pixels, b: Pixels): { mean: number; far: number } {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`the copy is ${b.w} × ${b.h}, the original ${a.w} × ${a.h}`);
  const n = a.w * a.h; let sum = 0, far = 0;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const e = Math.abs(a.d[i * a.c + (a.c < 3 ? 0 : c)]! - b.d[i * b.c + (b.c < 3 ? 0 : c)]!); sum += e; if (e > 12) far++; }
  return { mean: sum / (3 * n), far: 100 * far / (3 * n) };
}
/** Limits: the copy against the original, both read by macOS; and against the original read by other software (sharp), which reads some
 *  color profiles a little differently (up to 4 on Ted's files) but would show a picture turned, or in the wrong colors. sharp can't read
 *  some large Lightroom TIFFs (one uncompressed block); for those the first comparison stands alone, and other is null. */
export const LIMIT = { mean: 2, far: 2, other: 8 };

export interface FlatCheck { mean: number; far: number; other: number | null }
/** Makes the HEIC copy the session edits, and checks it against the original. Throws with the reason; nothing is left behind then. */
export async function makeEditingCopy(file: string, heic: string): Promise<FlatCheck> {
  const one = `${heic}.original.tif`, two = `${heic}.copy.tif`;
  try {
    const m = await open(file).metadata();
    const grey = (m.channels ?? 3) - (m.hasAlpha ? 1 : 0) < 3;
    const srgb = (from: string, to: string) => run('/usr/bin/sips', ['-s', 'format', 'tiff', '--matchTo', SRGB, from, '--out', to]);
    await Promise.all([run('/usr/bin/sips', ['-s', 'format', 'heic', '-s', 'formatOptions', '100', ...(grey ? ['--matchTo', SRGB] : []), file, '--out', heic]), srgb(file, one)]);
    if (!existsSync(heic)) throw new Error('macOS did not make the copy');
    if (m.hasAlpha && !(await open(one).stats()).isOpaque) throw new Error('it has transparent parts, which the finished JPEG cannot keep');
    await srgb(heic, two);
    const [a, b, o] = await Promise.all([pixels(one), pixels(two), flatKind(file) === 'TIFF' ? pixels(file).catch(() => null) : pixels(file)]), r = { ...compare(a, b), other: o && compare(o, b).mean };
    if (r.mean > LIMIT.mean || r.far > LIMIT.far || (r.other ?? 0) > LIMIT.other) throw new Error(`the copy does not match the original closely enough (${r.mean.toFixed(2)} of 255 on average, ${r.far.toFixed(2)}% of values more than 12 away${r.other === null ? '' : `; ${r.other.toFixed(2)} by the second check`})`);
    return r;
  } catch (e) { rmSync(heic, { force: true }); throw new Error(`${path.basename(file)} can't be edited: ${(e as Error).message}.`); } finally { rmSync(one, { force: true }); rmSync(two, { force: true }); }
}
