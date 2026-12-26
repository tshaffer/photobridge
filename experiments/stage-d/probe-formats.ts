// Which kind of HEIC copy of a JPEG or TIFF reproduces it best in Camera Raw? (Camera Raw ignores a separate settings file for JPEG,
// TIFF, PNG and JPEG XL; it applies one to HEIC.) Works in PhotoBridgeTrials/format-probe on copies only.
// Findings: docs/STATUS.md, "JPEG and TIFF sources".
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Guard, q } from './guard.ts';
import { setA, setTop } from './sidecar.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/format-probe'), g = new Guard(), at = (n: string) => path.join(dir, n);
const EMPTY = '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n  <rdf:Description rdf:about=""\n    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"\n    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"/>\n </rdf:RDF>\n</x:xmpmeta>\n';
const plain = setTop(EMPTY, 'crs:ProcessVersion', '15.4'), bright = setA(plain, 'crs:Exposure2012', '+1.00');
/** Opens a file (through Camera Raw or directly) and saves it as a 16-bit Display P3 TIFF for comparison. */
const render = (file: string, raw: boolean, out: string) => g.open<any>('format probe', `app.displayDialogs = DialogModes.NO; var d = pbOpen(File(${q(file)})${raw ? ', new CameraRAWOpenOptions()' : ''}); var x = d.xmpMetadata.rawData, m = x.match(/crs:Exposure2012(?:="|>)([^"<]*)/);
  var r = {w: d.width.as('px'), h: d.height.as('px'), bits: String(d.bitsPerChannel).replace('BitsPerChannelType.', ''), exp: m ? m[1] : null}; try { r.profile = d.colorProfileName; } catch (e) { r.profile = 'none'; d.colorProfileName = 'sRGB IEC61966-2.1'; }
  d.flatten(); d.bitsPerChannel = BitsPerChannelType.SIXTEEN; if (r.profile !== 'Display P3') d.convertProfile('Display P3', Intent.RELATIVECOLORIMETRIC, false, false);
  var t = new TiffSaveOptions(); t.byteOrder = ByteOrder.IBM; t.imageCompression = TIFFEncoding.NONE; t.embedColorProfile = true; t.layers = false; t.alphaChannels = false; d.saveAs(File(${q(out)}), t, true); d.close(SaveOptions.DONOTSAVECHANGES); return J(r);`, 60);
const pixels = (f: string) => { const e = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-StripOffsets', '-ImageWidth', '-ImageHeight', '-BitsPerSample', f], { encoding: 'utf-8', maxBuffer: 1 << 26 }))[0];
  const off = Number(String(e.StripOffsets).split(' ')[0]), b = Buffer.from(readFileSync(f).subarray(off, off + e.ImageWidth * e.ImageHeight * 6)); return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const sips = (a: string[]) => execFileSync('/usr/bin/sips', a, { stdio: 'ignore' });
for (const src of process.argv.slice(2)) {
  const ext = path.extname(src), ref = at('ref.tif'), r0 = await render(at(src), false, ref), R = pixels(ref); console.log(`\n${src}: ${r0.w}×${r0.h} ${r0.bits} ${r0.profile}`);
  const makes: Record<string, (o: string) => void> = {
    sips100: (o) => sips(['-s', 'format', 'heic', '-s', 'formatOptions', '100', at(src), '--out', o]),
    // Photoshop could not open the 12-bit HEIC; kept to show it.
    ...(ext === '.tif' ? { enc12: (o: string) => { const p = at('enc.png'); execFileSync('/usr/bin/sips', ['-s', 'format', 'png', at(src), '--out', p], { stdio: 'ignore' }); execFileSync('/opt/homebrew/bin/heif-enc', ['-q', '98', '-b', '12', '-p', 'chroma=444', p, '-o', o], { stdio: 'ignore' }); } } : {})
  };
  for (const [name, make] of Object.entries(makes)) {
    const f = at(`${src.replace(/\W/g, '-')}-${name}.heic`), xmp = f.replace(/\.\w+$/, '.xmp'); rmSync(f, { force: true });
    try {
      const t = performance.now(); make(f); const ms = Math.round(performance.now() - t); if (!existsSync(f)) throw new Error('not made');
      const m = JSON.parse(execFileSync('/usr/local/bin/exiftool', ['-j', '-n', '-Orientation', '-ImageWidth', '-ImageHeight', '-BitDepthLuma', '-ChromaFormat', '-ProfileDescription', '-DateTimeOriginal', f], { encoding: 'utf-8' }))[0];
      writeFileSync(xmp, plain); const p = await render(f, true, at('out.tif')), P = pixels(at('out.tif')); let sum = 0, max = 0, over = 0, levels = new Set<number>();
      if (P.length === R.length) for (let i = 0; i < P.length; i++) { const e = Math.abs(P[i]! - R[i]!) / 257; sum += e; if (e > max) max = e; if (e > 4) over++; if (i % 3 === 1) levels.add(P[i]!); }
      writeFileSync(xmp, bright); const s = await render(f, true, at('out2.tif'));
      console.log(`${name.padEnd(8)} exposure ${Number(s.exp) === 1 ? 'APPLIED' : `ignored (${s.exp})`}; ${m.BitDepthLuma}-bit chroma ${m.ChromaFormat} ${m.ProfileDescription}, orientation ${m.Orientation}, ${m.ImageWidth}×${m.ImageHeight}, date ${m.DateTimeOriginal ?? '-'}; difference ${P.length === R.length ? `${(sum / P.length).toFixed(3)} mean, ${max.toFixed(1)} max, ${(100 * over / P.length).toFixed(3)}% over 4 of 255; ${levels.size} green levels` : `size ${p.w}×${p.h}`}; ${(statSync(f).size / 1e6).toFixed(1)} MB, ${ms} ms`);
    } catch (e) { console.log(`${name.padEnd(8)} FAILED ${(e as Error).message.slice(-250)}`); }
  }
}
