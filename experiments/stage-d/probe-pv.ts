// Diagnoses the Stage D tone-settings failure: renders the session's sidecar with and without crs:ProcessVersion, at exposure +0.40 and +2.00.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Guard, q } from './guard.ts';
import { delA, setA } from './sidecar.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/pv-probe'), arw = path.join(dir, 'DSC02703.ARW'), xmp = path.join(dir, 'DSC02703.xmp');
const base = readFileSync(path.join(dir, 'session.xmp'), 'utf-8');
sharp.cache(false);
const g = new Guard();
const cases: Array<[string, string]> = [];
for (const pv of [null, '15.4']) for (const ev of ['+0.40', '+2.00']) { let x = setA(base, 'crs:Exposure2012', ev); if (pv) x = setA(x, 'crs:ProcessVersion', pv); cases.push([`PV ${pv ?? 'absent'}, exposure ${ev}`, x]); }
// Which setting makes Camera Raw assume the old process? Remove one at a time from the no-PV sidecar.
for (const k of ['Sharpness', 'LuminanceSmoothing', 'ColorNoiseReduction', 'Texture', 'Clarity2012', 'Saturation', 'Vibrance', 'Dehaze']) cases.push([`PV absent, without ${k}`, delA(base, `crs:${k}`)]);
for (const [name, x] of cases) {
  writeFileSync(xmp, x);
  const out = path.join(dir, 'out.jpg');
  const r = await g.act<any>('probe', `app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(arw)})); var x = d.xmpMetadata.rawData;
    var m = x.match(/<crs:ProcessVersion>([^<]*)</) || x.match(/crs:ProcessVersion="([^"]*)"/); var dup = d.duplicate('t', true); d.close(SaveOptions.DONOTSAVECHANGES);
    dup.resizeImage(UnitValue(800,'px'), undefined); dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); dup.bitsPerChannel = BitsPerChannelType.EIGHT;
    var o = new JPEGSaveOptions(); o.quality = 10; dup.saveAs(File(${q(out)}), o, true); dup.close(SaveOptions.DONOTSAVECHANGES); return J({pv: m ? m[1] : null});`, 120);
  const s = await sharp(out).stats();
  console.log(`${name.padEnd(36)} rendered PV ${r.pv}, mean RGB ${s.channels.slice(0, 3).map((c) => c.mean.toFixed(1)).join(' ')}`);
}
