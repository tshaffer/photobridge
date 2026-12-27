// Reads a picture for a before/after check, value for value, at the precision it was saved in.
// Checks compare the document's own pixels (Exp.exact: its own colors and bit depth, before any conversion). Never compare the 8-bit copies made
// for viewing: Photoshop 28's conversion from 16 to 8 bit is not repeatable. In IMG_3161 (3081 px wide, so the last of its 1024 px tiles is
// only 9 px wide) the same untouched picture came out 1 level different in about 570 pixels each time (docs/REMOVE_OBJECT.md).
import sharp from 'sharp';
export interface Exact { d: Uint8Array | Uint16Array; W: number; H: number; /** 1 level of 255 in these units */ level: number }
export async function exact(file: string): Promise<Exact> {
  const img = sharp(file, { limitInputPixels: false, ignoreIcc: true }), { depth, channels } = await sharp(file, { limitInputPixels: false }).metadata();
  if (channels !== 3 || (depth !== 'uchar' && depth !== 'ushort')) throw new Error(`the picture for the check has ${channels} channels of type ${depth}`);
  if (depth === 'uchar') { const { data, info } = await img.raw().toBuffer({ resolveWithObject: true }); return { d: data, W: info.width, H: info.height, level: 1 }; }
  const { data, info } = await img.toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  return { d: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), W: info.width, H: info.height, level: 257 };
}
/** What changed where it should not have, for the log and the message: how strongly (in levels of 255) and in which part of the picture. */
export interface Stray { count: number; most: number; box: [number, number, number, number] }
export const strayText = (s: Stray) => `the largest change is ${s.most < 0.01 ? 'under 0.01' : s.most.toFixed(2)} of 255 levels, between x ${s.box[0]} and ${s.box[2]}, y ${s.box[1]} and ${s.box[3]} px`;
