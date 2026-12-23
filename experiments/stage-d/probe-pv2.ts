// Adds the session's settings one at a time to SlideScan's minimal sidecar and checks that exposure still changes the render.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Guard, q } from './guard.ts';
import { getA, setA } from './sidecar.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/pv-probe'), arw = path.join(dir, 'DSC02703.ARW'), xmp = path.join(dir, 'DSC02703.xmp');
const session = readFileSync(path.join(dir, 'session.xmp'), 'utf-8');
const minimal = readFileSync(path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/inputs/DSC02703.slidescan.xmp'), 'utf-8');
sharp.cache(false);
const g = new Guard();
async function mean(x: string) {
  writeFileSync(xmp, x); const out = path.join(dir, 'out.jpg');
  const r = await g.act<any>('probe', `app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(arw)})); var x = d.xmpMetadata.rawData;
    var m = x.match(/<crs:ProcessVersion>([^<]*)</) || x.match(/crs:ProcessVersion="([^"]*)"/); var e = x.match(/<crs:Exposure2012>([^<]*)</) || x.match(/crs:Exposure2012="([^"]*)"/);
    var dup = d.duplicate('t', true); d.close(SaveOptions.DONOTSAVECHANGES);
    dup.resizeImage(UnitValue(800,'px'), undefined); dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); dup.bitsPerChannel = BitsPerChannelType.EIGHT;
    var o = new JPEGSaveOptions(); o.quality = 10; dup.saveAs(File(${q(out)}), o, true); dup.close(SaveOptions.DONOTSAVECHANGES); return J({pv: m ? m[1] : null, ev: e ? e[1] : null});`, 120);
  const s = await sharp(out).stats();
  return { ...r, L: s.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3 };
}
const keys = ['Contrast2012', 'Highlights2012', 'Shadows2012', 'Whites2012', 'Blacks2012', 'Temperature', 'Tint', 'Texture', 'Clarity2012', 'Dehaze', 'Vibrance', 'Saturation', 'Sharpness', 'LuminanceSmoothing', 'ColorNoiseReduction', 'WhiteBalance'];
let x = minimal;
for (const k of ['(none)', ...keys]) {
  if (k !== '(none)') x = setA(x, `crs:${k}`, getA(session, `crs:${k}`)!);
  const a = await mean(setA(x, 'crs:Exposure2012', '+0.40')), b = await mean(setA(x, 'crs:Exposure2012', '+2.00'));
  console.log(`+ ${k.padEnd(20)} PV ${a.pv}/${b.pv}  docEV ${a.ev}/${b.ev}  mean L ${a.L.toFixed(1)} -> ${b.L.toFixed(1)}  ${Math.abs(b.L - a.L) > 5 ? 'exposure works' : 'EXPOSURE IGNORED'}`);
}
