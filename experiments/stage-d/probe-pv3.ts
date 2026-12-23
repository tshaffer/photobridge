// Same ARW under a different name: does the render follow the settings when no same-named document is open?
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Guard, q } from './guard.ts';
import { setA } from './sidecar.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/pv-probe');
const minimal = readFileSync(path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/inputs/DSC02703.slidescan.xmp'), 'utf-8');
const g = new Guard();
for (const stem of ['DSC02703', 'PROBE02703']) {
  const arw = path.join(dir, `${stem}.ARW`), xmp = path.join(dir, `${stem}.xmp`);
  if (!existsSync(arw)) copyFileSync(path.join(dir, 'DSC02703.ARW'), arw);
  for (const ev of ['+0.40', '+2.00']) {
    writeFileSync(xmp, setA(minimal, 'crs:Exposure2012', ev)); const out = path.join(dir, 'out.jpg');
    const r = await g.act<any>('probe', `app.displayDialogs = DialogModes.NO; var n0 = app.documents.length; var names = []; for (var i=0;i<n0;i++) names.push(app.documents[i].name + '#' + app.documents[i].id);
      var d = app.open(File(${q(arw)})); var n1 = app.documents.length; var id = d.id, nm = d.name;
      var dup = d.duplicate('t', true); d.close(SaveOptions.DONOTSAVECHANGES);
      dup.resizeImage(UnitValue(800,'px'), undefined); dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); dup.bitsPerChannel = BitsPerChannelType.EIGHT;
      var o = new JPEGSaveOptions(); o.quality = 10; dup.saveAs(File(${q(out)}), o, true); dup.close(SaveOptions.DONOTSAVECHANGES); return J({before: names, n1: n1, id: id, name: nm});`, 120);
    const s = await sharp(out).stats();
    console.log(`${stem} EV ${ev}: mean L ${(s.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3).toFixed(1)}  open before: ${r.before.join(', ')}  opened #${r.id} ${r.name}, docs after open ${r.n1}`);
  }
}
