// Change E: the checks Claude Code made by hand after every pilot delivery, made by PhotoBridge itself in check_import. They start
// from the files on the drive and the delivery record, not from what PhotoBridge remembers having done. Read only.
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PARTIAL, roots, type Placed } from './delivery.ts';
import { sha, type State } from './session.ts';

export interface SelfCheck { ok: string[]; problems: string[]; questions: string[]; notes: string[] }

/** The merged picture stored in a PSD, averaged over f × f blocks, with its profile. Read directly from the file: other readers take a
 *  kept mask (alpha channel) for transparency. */
export function psdPicture(file: string, long = 1500): { width: number; height: number; depth: number; w: number; h: number; f: number; data: Uint16Array; icc: Buffer | null } {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const read = (at: number, n: number) => { const b = Buffer.alloc(n); if (at + n > size || readSync(fd, b, 0, n, at) !== n) throw new Error('the PSD is cut short'); return b; };
    const head = read(0, 26);
    if (head.toString('latin1', 0, 4) !== '8BPS' || head.readUInt16BE(4) !== 1) throw new Error('not a PSD file');
    const channels = head.readUInt16BE(12), height = head.readUInt32BE(14), width = head.readUInt32BE(18), depth = head.readUInt16BE(22);
    if (head.readUInt16BE(24) !== 3 || channels < 3 || (depth !== 8 && depth !== 16)) throw new Error('not an 8- or 16-bit RGB PSD');
    let at = 26; at += 4 + read(at, 4).readUInt32BE(0);
    const resLen = read(at, 4).readUInt32BE(0), res = read(at + 4, resLen); at += 4 + resLen;
    at += 4 + read(at, 4).readUInt32BE(0);
    let icc: Buffer | null = null, merged = true;
    for (let p = 0; p + 12 <= res.length && res.toString('latin1', p, p + 4) === '8BIM';) {
      const id = res.readUInt16BE(p + 4), nameLen = (res[p + 6]! + 2) & ~1, n = res.readUInt32BE(p + 6 + nameLen), d = p + 10 + nameLen;
      if (id === 1039) icc = Buffer.from(res.subarray(d, d + n));
      if (id === 1057) merged = res[d + 4] === 1;
      p = d + ((n + 1) & ~1);
    }
    if (!merged) throw new Error('the PSD was saved without its merged picture');
    const comp = read(at, 2).readUInt16BE(0); at += 2;
    if (comp > 1) throw new Error(`the PSD's merged picture uses compression ${comp}, which PhotoBridge cannot read`);
    const bytes = depth / 8, row = width * bytes, f = Math.max(1, Math.floor(Math.max(width, height) / long)), w = Math.floor(width / f), h = Math.floor(height / f);
    const counts = comp ? read(at, channels * height * 2) : null; if (counts) at += counts.length;
    const sum = new Float64Array(w * h * 3);
    for (let c = 0; c < 3; c++) {
      let plane: Buffer;
      if (!counts) { plane = read(at, row * height); at += row * height; }
      else {
        let n = 0; for (let y = 0; y < height; y++) n += counts.readUInt16BE((c * height + y) * 2);
        const src = read(at, n); at += n; plane = Buffer.alloc(row * height);
        for (let y = 0, s = 0; y < height; y++) {
          const end = s + counts.readUInt16BE((c * height + y) * 2); let o = y * row; const stop = o + row;
          while (s < end) { const k = src.readInt8(s++); if (k >= 0) { src.copy(plane, o, s, s + k + 1); s += k + 1; o += k + 1; } else if (k > -128) { plane.fill(src[s++]!, o, o + 1 - k); o += 1 - k; } }
          if (o !== stop) throw new Error('the PSD\'s merged picture is damaged');
        }
      }
      for (let y = 0; y < h * f; y++) for (let x = 0, r = y * row, t = Math.floor(y / f) * w; x < w * f; x++) {
        const i = r + x * bytes; sum[(t + Math.floor(x / f)) * 3 + c]! += depth === 16 ? plane[i]! * 256 + plane[i + 1]! : plane[i]! * 257;
      }
    }
    const data = new Uint16Array(sum.length); for (let i = 0; i < sum.length; i++) data[i] = Math.round(sum[i]! / (f * f));
    return { width, height, depth, w, h, f, data, icc };
  } finally { closeSync(fd); }
}

/** A plain 16-bit RGB TIFF with a profile, so that sharp converts from the PSD's own color space. */
function tiff(p: { w: number; h: number; data: Uint16Array; icc: Buffer | null }): Buffer {
  const px = Buffer.from(p.data.buffer, p.data.byteOffset, p.data.byteLength), icc = p.icc ?? Buffer.alloc(0), tags: Array<[number, number, number, number]> = [];
  const n = p.icc ? 11 : 10, bitsAt = 8 + 2 + n * 12 + 4, iccAt = bitsAt + 6, pxAt = (iccAt + icc.length + 1) & ~1;
  tags.push([256, 4, 1, p.w], [257, 4, 1, p.h], [258, 3, 3, bitsAt], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, pxAt], [277, 3, 1, 3], [278, 4, 1, p.h], [279, 4, 1, px.length], [284, 3, 1, 1]);
  if (p.icc) tags.push([34675, 7, icc.length, iccAt]);
  const b = Buffer.alloc(pxAt + px.length); b.write('II'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(n, 8);
  tags.forEach(([t, ty, c, v], i) => { const o = 10 + i * 12; b.writeUInt16LE(t, o); b.writeUInt16LE(ty, o + 2); b.writeUInt32LE(c, o + 4); b.writeUInt32LE(v, o + 8); });
  for (let i = 0; i < 3; i++) b.writeUInt16LE(16, bitsAt + i * 2);
  icc.copy(b, iccAt); px.copy(b, pxAt); return b;
}

/** Mean difference (0–255) between the PSD's merged picture and the JPEG, over the whole picture and in the worst of 16 × 16 parts. */
export async function psdAgainstJpeg(psd: string, jpg: string): Promise<{ width: number; height: number; depth: number; mean: number; worst: number }> {
  const p = psdPicture(psd), a = await sharp(tiff(p)).toColourspace('srgb').raw({ depth: 'uchar' }).toBuffer();
  const j = await sharp(jpg).removeAlpha().toColourspace('srgb').raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  if (j.info.width !== p.width || j.info.height !== p.height) throw new Error(`the PSD is ${p.width} × ${p.height} but the JPEG is ${j.info.width} × ${j.info.height}`);
  const { w, h, f } = p, b = new Float64Array(w * h * 3), W = j.info.width;
  for (let y = 0; y < h * f; y++) for (let x = 0; x < w * f; x++) { const s = (y * W + x) * 3, t = (Math.floor(y / f) * w + Math.floor(x / f)) * 3; b[t]! += j.data[s]!; b[t + 1]! += j.data[s + 1]!; b[t + 2]! += j.data[s + 2]!; }
  const N = 16, part = new Float64Array(N * N), cnt = new Float64Array(N * N); let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    const i = (y * w + x) * 3 + c, d = Math.abs(a[i]! - b[i]! / (f * f)), q = Math.floor((y * N) / h) * N + Math.floor((x * N) / w);
    sum += d; part[q]! += d; cnt[q]!++;
  }
  return { width: p.width, height: p.height, depth: p.depth, mean: sum / b.length, worst: Math.max(...part.map((v, i) => v / Math.max(1, cnt[i]!))) };
}

const problem = (e: unknown) => (e as Error).message;
/** Everything about a delivery that can be checked from the files. `jpg` is the picture as it now is in Tedography. */
export async function selfCheck(s: State, jpg: string): Promise<SelfCheck> {
  const r: SelfCheck = { ok: [], problems: [], questions: [], notes: [] }, files = s.delivered!.files, t = s.target!;
  const hash = (f: string) => { try { return existsSync(f) ? sha(f) : null; } catch { return null; } };
  const role = (x: string) => files.find((f) => f.role === x);
  // 1. Every delivered file, except a photo's JPEG, which Import moves (checkImport compares that one).
  const kept = files.filter((f) => !(t.kind === 'photo' && f.role === 'finished JPEG')), good: string[] = [];
  for (const f of kept) {
    const h = hash(f.path);
    if (h === f.sha) good.push(f.role);
    else if (/working sidecar/.test(f.role)) r.questions.push(`the working sidecar ${f.path} ${h ? 'was changed after the delivery' : 'is no longer there'}. The record keeps its own copy of the settings.`);
    else r.problems.push(`${f.role} ${f.path} ${h ? 'is not the file that was delivered' : existsSync(f.path) ? 'cannot be read' : 'is missing'}.`);
  }
  if (good.length) r.ok.push(`Delivered files as recorded: ${good.join(', ')}`);
  if (!role('master PSD')) r.notes.push('No master PSD belongs to this delivery (it had no Photoshop phase).');
  // 2. The record says what was delivered.
  try {
    const rec = JSON.parse(readFileSync(s.delivered!.record!, 'utf-8')), bad: string[] = [];
    for (const f of files.filter((x) => x.role !== 'delivery record')) { const e = (rec.files as Placed[]).find((x) => x.role === f.role); if (e?.sha !== f.sha || e.path !== f.path) bad.push(`its entry for the ${f.role}`); }
    if (rec.approval?.code !== s.delivered!.code) bad.push('the approval code');
    if (rec.original?.sha !== (s.sourceSha ?? s.startArwSha)) bad.push('the original\'s fingerprint');
    if ((rec.generatedContent?.length ?? 0) !== (s.removals?.length ?? 0)) bad.push('the list of generated content');
    if (bad.length) r.problems.push(`the delivery record is wrong about ${bad.join(', ')}.`);
    else r.ok.push(`Delivery record complete${s.removals?.length ? `, naming ${s.removals.length} generated ${s.removals.length > 1 ? 'areas' : 'area'}` : ''}`);
    const f = rec.framing?.final, m = await sharp(jpg).metadata();
    if (f && (f.width !== m.width || f.height !== m.height)) r.problems.push(`the JPEG is ${m.width} × ${m.height}, but Ted approved ${f.width} × ${f.height}.`);
  } catch (e) { r.problems.push(`the delivery record cannot be read (${problem(e)}).`); }
  // 3. The JPEG itself: every pixel readable, and really sRGB.
  try {
    const m = await sharp(jpg).metadata(); await sharp(jpg, { failOn: 'warning' }).stats();
    const icc = m.icc ? m.icc.toString('latin1').replace(/\0/g, '') : '';
    if (m.format !== 'jpeg' || m.channels !== 3 || m.hasAlpha || m.depth !== 'uchar') r.problems.push(`the JPEG is ${m.format}, ${m.channels} channels, ${m.depth}; expected an 8-bit RGB JPEG.`);
    else if (!/sRGB/.test(icc)) r.problems.push(`the JPEG's color profile is ${icc ? 'not sRGB' : 'missing'}.`);
    else r.ok.push(`JPEG readable, ${m.width} × ${m.height}, 8-bit sRGB`);
  } catch (e) { r.problems.push(`the JPEG cannot be read completely (${problem(e)}).`); }
  // 4. The master PSD shows the same picture as the JPEG.
  const psd = role('master PSD');
  if (psd && existsSync(psd.path)) try {
    const d = await psdAgainstJpeg(psd.path, jpg), text = `${d.mean.toFixed(2)} of 255 on average, ${d.worst.toFixed(2)} in the most different part`;
    if (d.mean > 1.2 || d.worst > 2) // the 18 pilot deliveries: at most 0.66 and 0.77
      r.problems.push(`the master PSD does not show the same picture as the JPEG (${text}).`);
    else r.ok.push(`Master PSD (${d.depth}-bit) shows the same picture as the JPEG (difference ${text})`);
  } catch (e) { r.problems.push(`the master PSD could not be compared with the JPEG: ${problem(e)}.`); }
  // 5. The prepared copy Ted exported. Tedography may tidy it away.
  if (s.prepared && s.prepared !== s.source) { const h = hash(s.prepared);
    if (h === (s.preparedSha ?? s.sourceSha ?? s.startArwSha)) r.ok.push('Prepared copy unchanged'); else if (existsSync(s.prepared)) r.problems.push(`the prepared copy ${s.prepared} has changed.`); else r.notes.push(`The prepared copy ${path.basename(s.prepared)} is no longer there; Tedography may have tidied it away.`); }
  // 6. A slide's earlier display is kept, so Restore works.
  if (t.kind === 'slide') {
    const batch = path.basename(t.batchDir), lib = path.join(roots().scans, '..', 'Library'), mine = role('finished JPEG')?.sha.slice(0, 12);
    const at = [path.join(lib, 'Trash', batch, '.tedography-display'), path.join(lib, batch, '.tedography-display')];
    const old = at.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).filter((n) => !n.startsWith('.') && n.toLowerCase().startsWith(`${s.stem.toLowerCase()}__`) && !n.includes(`__${mine}`)));
    if (old.length) r.ok.push(`Earlier display kept for Restore (${old[0]})`); else r.questions.push('no earlier display of this slide was found, so Restore may have nothing to go back to.');
  }
  // 7. Nothing half-written left where files were placed.
  const left = [...new Set([...files.map((f) => path.dirname(f.path)), roots().returned])].map((d) => path.join(d, PARTIAL)).filter((d) => existsSync(d) && readdirSync(d).some((n) => !n.startsWith('._')));
  if (left.length) r.questions.push(`unfinished files were left in ${left.join(', ')}.`); else r.ok.push('No unfinished files left behind');
  return r;
}
export const describeSelfCheck = (c: SelfCheck) => [
  `Self-check: ${c.problems.length ? `${c.problems.length} PROBLEM${c.problems.length > 1 ? 'S' : ''}` : c.questions.length ? `${c.questions.length} to look into` : 'all passed'}.`,
  ...c.problems.map((x) => `- PROBLEM: ${x}`), ...c.questions.map((x) => `- To look into: ${x}`), ...c.ok.map((x) => `- OK: ${x}.`), ...c.notes.map((x) => `- Note: ${x}`),
  'Not covered: how the picture looks, and its album and date in Tedography. Those are for Ted.'];
