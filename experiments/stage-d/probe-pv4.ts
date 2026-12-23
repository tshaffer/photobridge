import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Guard, q } from './guard.ts';
import { setA } from './sidecar.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/pv-probe'), arw = path.join(dir, 'PROBE02703.ARW'), xmp = path.join(dir, 'PROBE02703.xmp');
const minimal = readFileSync(path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/inputs/DSC02703.slidescan.xmp'), 'utf-8');
const g = new Guard();
const variants: Array<[string, string, 'merged' | 'direct']> = [
  ['plain, merged dup', minimal, 'merged'], ['EV +2, merged dup', setA(minimal, 'crs:Exposure2012', '+2.00'), 'merged'],
  ['WB 3000, merged dup', setA(setA(setA(minimal, 'crs:WhiteBalance', 'Custom'), 'crs:Temperature', '3000'), 'crs:Tint', '0'), 'merged'],
  ['plain, direct', minimal, 'direct'], ['EV +2, direct', setA(minimal, 'crs:Exposure2012', '+2.00'), 'direct']];
for (const [name, x, how] of variants) { if (process.argv[2]) await new Promise((r) => setTimeout(r, Number(process.argv[2]) * 1000));
  writeFileSync(xmp, x); const out = path.join(dir, 'out.jpg');
  await g.act('probe', `app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(arw)}));
    var w = d.width.as('px'), h = d.height.as('px');
    var t = ${how === 'merged' ? `d.duplicate('t', true); d.close(SaveOptions.DONOTSAVECHANGES)` : 'd'};
    t.resizeImage(UnitValue(Math.round(w/4),'px'), UnitValue(Math.round(h/4),'px')); t.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); t.bitsPerChannel = BitsPerChannelType.EIGHT;
    var o = new JPEGSaveOptions(); o.quality = 10; t.saveAs(File(${q(out)}), o, true); t.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 120);
  const s = await sharp(out).stats();
  console.log(name.padEnd(22), 'mean RGB', s.channels.slice(0, 3).map((c) => c.mean.toFixed(1)).join(' '));
}
