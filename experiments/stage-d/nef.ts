// Nikon NEF photographs: what their files say that Camera Raw's result depends on. Found on Ted's D70 files (2026-12-25):
//  - many files named .NEF are JPEGs or web pages, so the content decides, not the name;
//  - the size in the file (3040 × 2014) is the sensor's; Camera Raw makes 3008 × 2000, as the camera's own JPEG inside the file;
//  - files turned in Nikon Transfer or Nikon Capture keep the turn only in Nikon's private data, which Camera Raw applies by itself;
//  - ISO and lens are only in Nikon's private data.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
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
  const e = JSON.parse(tool(['-j', '-FileType', '-Make', file]))[0];
  return e.FileType === 'NEF' && /nikon/i.test(e.Make ?? '') ? null : `${name} is ${e.FileType ?? 'an unknown kind of file'}, not a Nikon RAW file.`;
}

export interface NefShape { frame: { width: number; height: number }; orientation0: number; hiddenTurns: number }
/** The picture's size before orientation (confirmed by the first render), its orientation, and the turn hidden in Nikon's data. */
export async function nefShape(file: string): Promise<NefShape> {
  const e = JSON.parse(tool(['-j', '-n', '-G1', '-IFD0:Orientation', '-NikonCapture:Rotation', '-ImageWidth', '-ImageHeight', file]))[0];
  const orientation0 = Number(e['IFD0:Orientation'] ?? 1), rotation = Number(e['NikonCapture:Rotation'] ?? 0);
  if (![0, 90, 180, 270].includes(rotation)) throw new Error(`${path.basename(file)} was turned by ${rotation}° in Nikon's software; only quarter turns are supported.`);
  if (rotation && orientation0 !== 1) throw new Error(`${path.basename(file)} was turned both by the camera and in Nikon's software, which has not been tested. Tell Ted: Claude Code needs to look at this file.`);
  let frame: NefShape['frame'] | null = null;
  try { const m = await sharp(tool(['-b', '-JpgFromRaw', file], 'buffer')).metadata(); if (m.width && m.height) frame = { width: Math.max(m.width, m.height), height: Math.min(m.width, m.height) }; } catch { /* no JPEG inside */ }
  if (!frame) { const k = Object.keys(e), v = (n: string) => Number(e[k.find((x) => x.endsWith(`:${n}`))!]); frame = { width: v('ImageWidth'), height: v('ImageHeight') }; }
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
