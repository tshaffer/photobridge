// EXPERIMENT (not part of PhotoBridge's tools): drives Photoshop 28.1's Remove Tool by script.
// The command is Photoshop's own "toolRecording" event, which an action records when "Allow Tool Recording" is on.
// Its stroke data is an undocumented binary list of points in image pixels; the layout below was learned from one recorded stroke.
// Generative AI is always requested OFF, so the picture is processed on this Mac. (removeButton, the selection-based command, always uploads.)
import { execFileSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import sharp from 'sharp';
sharp.cache(false);
export const APP = '/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app';
const HEAD = Buffer.from('000000060200000001000000' + '0d31315452656d6f7665546f6f6c' + '00000012' + Buffer.from('16TRemoveBrushTool').toString('hex') + '00000012' + Buffer.from('16TRemoveBrushTool').toString('hex') + '00000006' + Buffer.from('<NULL>').toString('hex'), 'hex');
export type Pt = [number, number];
export function strokeData(pts: Pt[], step = 3): Buffer {
  const p: Pt[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1]!, [c, d] = pts[i]!, n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / step)); for (let k = 1; k <= n; k++) p.push([a + (c - a) * k / n, b + (d - b) * k / n]); }
  p.push(p[p.length - 1]!);
  const out = Buffer.alloc(HEAD.length + 4 + 63 * p.length); HEAD.copy(out); out.writeUInt32BE(p.length, HEAD.length);
  p.forEach(([x, y], i) => { const o = HEAD.length + 4 + 63 * i; out[o] = i === p.length - 1 ? 1 : 0; out[o + 1] = i ? 1 : 0; out.write('    ', o + 8, 'latin1'); out.writeDoubleBE(i * 0.004, o + 12); out.writeFloatBE(x, o + 20); out.writeFloatBE(y, o + 24); out[o + 52] = 1; out.writeDoubleBE(i ? i * 0.004 + 1e-5 : 0, o + 55); });
  return out;
}

/** Back-and-forth lines covering a disc of radius r with a brush of this diameter. */
export function disc(cx: number, cy: number, r: number, brush: number): Pt[] {
  const inner = Math.max(0.5, r - brush / 2), k = Math.max(1, Math.ceil(2 * inner / (brush * 0.5))), out: Pt[] = [];
  for (let q = 0; q <= k; q++) { const y = -inner + 2 * inner * q / k, w = Math.max(0.5, Math.sqrt(Math.max(0, inner * inner - y * y))), a: Pt[] = [[cx - w, cy + y], [cx + w, cy + y]]; out.push(...(q % 2 ? a.reverse() : a)); }
  return out;
}
export const JS = `var s=stringIDToTypeID;
function E(f){ var t=new Date().getTime(); f(); return new Date().getTime()-t; }
function tool(n){ var r=new ActionReference(); r.putClass(s(n)); var d=new ActionDescriptor(); d.putReference(s('null'),r); executeAction(s('select'),d,DialogModes.NO); }
function brush(n){ var r=new ActionReference(); r.putEnumerated(s('brush'),s('ordinal'),s('targetEnum')); var d=new ActionDescriptor(); d.putReference(s('null'),r); var b=new ActionDescriptor(); b.putUnitDouble(s('masterDiameter'),s('pixelsUnit'),n); d.putObject(s('to'),s('brush'),b); executeAction(s('set'),d,DialogModes.NO); }
function rd(f){ var g=new File(f); g.encoding='BINARY'; g.open('r'); var t=g.read(); g.close(); return t; }
function remove(file,size,all,newLayer,mode){ tool('removeTool'); brush(size); var a=new ActionDescriptor(),r=new ActionReference(); r.putClass(s('removeTool')); a.putReference(s('null'),r);
 function en(k,v){ a.putEnumerated(s(k),s(k),s(v)); } en('selectionMode','selectionModeAdd'); en('useGenerativeAIMode',mode||'useGenerativeAIDoNotUse'); en('useGenerativeAIProcessing','useGenerativeAIProcessingDevice'); en('removalArea','selectedArea');
 a.putBoolean(s('sampleAllLayers'),all); a.putBoolean(s('outputToNewLayer'),newLayer); a.putData(s('toolRecordingData'),rd(file)); return E(function(){ executeAction(s('toolRecording'),a,DialogModes.NO); }); }
function docByName(n){ for (var i=0;i<app.documents.length;i++) if (app.documents[i].name===n) return app.documents[i]; throw new Error('no document '+n); }
function use(n){ var d=docByName(n); if (d.fullName.fsName.indexOf('/PhotoBridgeTrials/remove-tool/')<0) throw new Error('not a disposable document'); app.activeDocument=d; return d; }
function hist(d){ var a=[]; for (var i=0;i<d.historyStates.length;i++) a.push(d.historyStates[i].name); return a; }
function tif(d,f,layer){ var keep=d.activeHistoryState, v=[]; var c=d.duplicate('pbtmp',layer===undefined); if(layer!==undefined){ for (var i=0;i<c.layers.length;i++) c.layers[i].visible=(i===layer); c.flatten(); } var o=new TiffSaveOptions(); o.imageCompression=TIFFEncoding.NONE; o.layers=false; o.alphaChannels=false; c.saveAs(new File(f),o,true); c.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument=d; }
function layers(d){ var l=[]; for (var i=0;i<d.layers.length;i++) l.push(d.layers[i].name); return l.join(','); }
`;
export function ps(js: string, sec = 120): string {
  return execFileSync('osascript', ['-e', `on run argv\nwith timeout of ${sec} seconds\ntell application "${APP}" to do javascript (item 1 of argv)\nend timeout\nend run`, `${JS}\n(function(){ app.preferences.rulerUnits=Units.PIXELS; ${js} })();`], { encoding: 'utf-8', maxBuffer: 1 << 26 }).trim();
}
export const writeStroke = (f: string, pts: Pt[]) => writeFileSync(f, strokeData(pts));
export interface Img { d: Uint16Array; W: number; H: number }
export async function img(f: string): Promise<Img> { const { data, info } = await sharp(f, { limitInputPixels: false }).removeAlpha().toColourspace('rgb16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true }); return { d: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), W: info.width, H: info.height }; }
/** Which pixels differ: share, bounding box, and the farthest changed pixel outside the painted area (distance to the stroke minus the brush radius). */
export function diff(a: Img, b: Img, strokes: Pt[][] = [], size = 0) {
  let n = 0, x0 = a.W, y0 = a.H, x1 = -1, y1 = -1, far = -Infinity, max = 0; const seg: [Pt, Pt][] = strokes.flatMap((p) => p.slice(1).map((q, i) => [p[i]!, q] as [Pt, Pt]));
  for (let y = 0; y < a.H; y++) for (let x = 0; x < a.W; x++) { const i = (y * a.W + x) * 3, m = Math.max(Math.abs(a.d[i]! - b.d[i]!), Math.abs(a.d[i + 1]! - b.d[i + 1]!), Math.abs(a.d[i + 2]! - b.d[i + 2]!)); if (!m) continue;
    n++; max = Math.max(max, m); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (seg.length) { let q = Infinity; for (const [[ax, ay], [bx, by]] of seg) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / (dx * dx + dy * dy || 1))); q = Math.min(q, Math.hypot(x + .5 - ax - t * dx, y + .5 - ay - t * dy)); } far = Math.max(far, q - size / 2); } }
  return { n, box: n ? [x0, y0, x1, y1] : null, far: Number.isFinite(far) ? +far.toFixed(1) : 0, max };
}
