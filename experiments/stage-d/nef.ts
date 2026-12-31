// Nikon NEF photographs: what their files say that Camera Raw's result depends on. Found on Ted's D70 files (2026-12-25):
//  - many files named .NEF are JPEGs or web pages, so the content decides, not the name;
//  - the size in the file (3040 × 2014) is the sensor's; Camera Raw makes 3008 × 2000, as the camera's own JPEG inside the file;
//  - after Nikon Capture Editor saved a file, the JPEG inside is only a small preview (384 × 255), so it says nothing about the size;
//  - after Capture NX saved one, the JPEG inside can be its own edited version in another shape (3008 × 2318, 2264 × 3008), while the RAW
//    picture is still whole;
//  - files turned in Nikon Transfer or Nikon Capture keep the turn only in Nikon's private data, which Camera Raw applies by itself;
//  - ISO and lens are only in Nikon's private data.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const tool = (args: string[], encoding: 'utf-8' | 'buffer' = 'utf-8') => execFileSync('/usr/local/bin/exiftool', args, { encoding: encoding as any, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }) as any;

/** Why this file can't be edited as a NEF, or null. Quick: used for everything that is waiting. */
export function nefProblem(file: string): string | null {
  const name = path.basename(file), b = Buffer.alloc(4), fd = openSync(file, 'r');
  try { readSync(fd, b, 0, 4, 0); } finally { closeSync(fd); }
  if (b[0] === 0xff && b[1] === 0xd8) return `${name} is a JPEG with a .NEF name, not a Nikon RAW file.`;
  const h = b.toString('hex');
  if (h !== '4d4d002a' && h !== '49492a00') return `${name} is not a Nikon RAW file, whatever its name says.`;
  const st = statSync(file), key = `${file}|${st.size}|${st.mtimeMs}|${st.ctimeMs}`; // asked for every waiting NEF, 0.1 s each: once per file and state of it
  let e = kinds.get(key); if (!e) kinds.set(key, e = JSON.parse(tool(['-j', '-FileType', '-Make', file]))[0] as Kind);
  return e.FileType === 'NEF' && /nikon/i.test(e.Make ?? '') ? null : `${name} is ${e.FileType ?? 'an unknown kind of file'}, not a Nikon RAW file.`;
}
interface Kind { FileType?: string; Make?: string }
const kinds = new Map<string, Kind>();

export interface NefShape { frame: { width: number; height: number }; orientation0: number; hiddenTurns: number }
/** The picture's size before orientation (confirmed by the first render), its orientation, and the turn hidden in Nikon's data. */
// Camera Raw's size by camera and sensor size, measured on Ted's files (2026-12-30). The first render must still agree (Session.ensureRender).
const RENDERED: Record<string, { width: number; height: number }> = { 'NIKON D70 3040x2014': { width: 3008, height: 2000 } };
export async function nefShape(file: string): Promise<NefShape> {
  const e = JSON.parse(tool(['-j', '-n', '-G1', '-IFD0:Orientation', '-NikonCapture:Rotation', '-IFD0:Model', '-ImageWidth', '-ImageHeight', file]))[0];
  const orientation0 = Number(e['IFD0:Orientation'] ?? 1), rotation = Number(e['NikonCapture:Rotation'] ?? 0);
  if (![0, 90, 180, 270].includes(rotation)) throw new Error(`${path.basename(file)} was turned by ${rotation}° in Nikon's software; only quarter turns are supported.`);
  if (rotation && orientation0 !== 1) throw new Error(`${path.basename(file)} was turned both by the camera and in Nikon's software, which has not been tested. Tell Ted: Claude Code needs to look at this file.`);
  // The RAW picture itself is the largest one in the file; the others are previews.
  const sizes = Object.keys(e).filter((k) => k.endsWith(':ImageWidth')).map((k) => ({ width: Number(e[k]), height: Number(e[k.replace(/ImageWidth$/, 'ImageHeight')]) })).filter((x) => x.width > 0 && x.height > 0);
  const sensor = sizes.sort((p, q) => q.width * q.height - p.width * p.height)[0];
  let frame: NefShape['frame'] | null = (sensor && RENDERED[`${e['IFD0:Model']} ${sensor.width}x${sensor.height}`]) ?? null; // measured: better than any JPEG inside
  if (!frame) try { const m = await sharp(tool(['-b', '-JpgFromRaw', file], 'buffer')).metadata(); if (m.width && m.height) frame = { width: Math.max(m.width, m.height), height: Math.min(m.width, m.height) }; } catch { /* no JPEG inside */ }
  if (frame && sensor && (Math.abs(sensor.width - frame.width) > 64 || Math.abs(sensor.height - frame.height) > 64)) frame = null; // a small preview, or a version cropped or reshaped in Capture NX
  frame ??= sensor ?? { width: 0, height: 0 };
  if (!frame.width || !frame.height) throw new Error('Could not read the picture\'s size.');
  return { frame, orientation0, hiddenTurns: rotation / 90 };
}

const cache = new Map<string, { iso: number | null; lens: string | null }>();
/** ISO and lens, from wherever this Nikon keeps them. An uncertain lens (several with the same number) is left out. */
export function nikonTags(file: string): { iso: number | null; lens: string | null } {
  const had = cache.get(file); if (had) return had;
  const e = JSON.parse(tool(['-j', '-ISO', '-EXIF:LensModel', '-Composite:LensID', file]))[0], lens = e.LensModel ?? e.LensID ?? null;
  const r = { iso: Number(e.ISO) > 0 ? Number(e.ISO) : null, lens: lens && !/\bor\b|unknown/i.test(String(lens)) ? String(lens) : null };
  cache.set(file, r); return r;
}

// Detaching a NEF in Tedography puts the library's copy in Trash, and attaching it again makes a new one. A NEF in Trash is therefore
// never the library's original. The same goes for JPEG and TIFF, which are often deleted and imported again. For HEIC an extra copy in
// Trash still counts, as before.
export const trashedCopy = (file: string, media: string) => /\.(nef|jpe?g|tiff?)$/i.test(file) && file.startsWith(`${media.replace(/\/+$/, '')}/Trash/`);
