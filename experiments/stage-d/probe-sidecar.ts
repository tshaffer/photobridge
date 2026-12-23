// Does Camera Raw apply sliders written into SlideScan's minimal sidecar? Renders three variants and compares mean brightness.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Guard, q } from './guard.ts';
const dir = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-d/probe'), arw = path.join(dir, 'DSC02703.ARW'), xmp = path.join(dir, 'DSC02703.xmp');
const base = (extra: string) => `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   tiff:Orientation="8"
   crs:HasCrop="True"
   crs:CropTop="0.158748"
   crs:CropLeft="0.089231"
   crs:CropBottom="0.850835"
   crs:CropRight="0.925284"
   crs:CropAngle="-5.092136"
   crs:CropConstrainToWarp="0"${extra}/>
 </rdf:RDF>
</x:xmpmeta>
`;
const g = new Guard();
for (const [name, extra] of [['plain', ''], ['exp-only', '\n   crs:Exposure2012="+1.00"'], ['exp-pv', '\n   crs:ProcessVersion="15.4"\n   crs:HasSettings="True"\n   crs:Exposure2012="+1.00"'], ['wb', '\n   crs:WhiteBalance="Custom"\n   crs:Temperature="3500"\n   crs:Tint="+10"']] as const) {
  writeFileSync(xmp, base(extra));
  const out = path.join(dir, `${name}.jpg`);
  const t = performance.now();
  const r = await g.act<any>('probe render', `app.displayDialogs = DialogModes.NO; var d = app.open(File(${q(arw)})); var x = d.xmpMetadata.rawData;
    var w = d.width.as('px'), h = d.height.as('px'); var dup = d.duplicate('t', true); d.close(SaveOptions.DONOTSAVECHANGES);
    dup.resizeImage(UnitValue(Math.round(w/4),'px'), UnitValue(Math.round(h/4),'px')); dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false); dup.bitsPerChannel = BitsPerChannelType.EIGHT;
    var o = new JPEGSaveOptions(); o.quality = 10; dup.saveAs(File(${q(out)}), o, true); dup.close(SaveOptions.DONOTSAVECHANGES);
    function g(k){ var m = x.match(new RegExp('<crs:'+k+'>([^<]*)<')) || x.match(new RegExp('crs:'+k+'="([^"]*)"')); return m ? m[1] : null; }
    return J({w: w, h: h, exp: g('Exposure2012'), pv: g('ProcessVersion'), temp: g('Temperature'), wb: g('WhiteBalance'), sharp: g('Sharpness'), lnr: g('LuminanceSmoothing'), cnr: g('ColorNoiseReduction')});`, 120);
  const s = await sharp(out).stats();
  console.log(name, Math.round(performance.now() - t), 'ms', JSON.stringify(r), 'mean RGB', s.channels.slice(0, 3).map((c) => c.mean.toFixed(1)).join(' '));
}
