// Remove Tool strokes for remove_spots. Findings and limits: docs/REMOVE_TOOL.md.
// Photoshop's "toolRecording" command takes a stroke as undocumented binary data: a header, a count, and 63 bytes per
// point with x and y in image pixels. The layout was learned from one stroke recorded in Photoshop 28.1. Generative AI
// is always off, with no way to turn it on, so the picture stays on this Mac. Never use removeButton: it always uploads.
import { exact, type Stray } from './exact.ts';
export type Pt = [number, number];
export interface Spot { x: number; y: number; w: number; h: number }
export interface Stroke { pts: Pt[]; brush: number }

const str = (t: string) => { const b = Buffer.from(t, 'latin1'), n = Buffer.alloc(4); n.writeUInt32BE(b.length); return Buffer.concat([n, b]); };
const HEAD = Buffer.concat([Buffer.from('000000060200000001000000', 'hex'), Buffer.from([13]), Buffer.from('11TRemoveTool', 'latin1'), str('16TRemoveBrushTool'), str('16TRemoveBrushTool'), str('<NULL>')]);
const REC = 63;

export function strokeData(line: Pt[], step = 3): Buffer {
  const p: Pt[] = [line[0]!];
  for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1]!, [c, d] = line[i]!, n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / step)); for (let k = 1; k <= n; k++) p.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n]); }
  p.push(p[p.length - 1]!);
  const out = Buffer.alloc(HEAD.length + 4 + REC * p.length); HEAD.copy(out); out.writeUInt32BE(p.length, HEAD.length);
  p.forEach(([x, y], i) => {
    const o = HEAD.length + 4 + REC * i, t = i * 0.004;
    out[o] = i === p.length - 1 ? 1 : 0; out[o + 1] = i ? 1 : 0; out.write('    ', o + 8, 'latin1');
    out.writeDoubleBE(t, o + 12); out.writeFloatBE(x, o + 20); out.writeFloatBE(y, o + 24); out[o + 52] = 1; out.writeDoubleBE(i ? t + 1e-5 : 0, o + 55);
  });
  return out;
}
/** Back-and-forth lines that cover an ellipse (percent of the image), kept inside the image. */
export function spotStroke(e: Spot, W: number, H: number): Stroke {
  const cx = (e.x / 100) * W, cy = (e.y / 100) * H, a = Math.max(4, (e.w / 200) * W), b = Math.max(4, (e.h / 200) * H);
  const brush = Math.max(6, Math.round(Math.min(a, b) * 1.2)), r = brush / 2, along = a >= b;
  const L = Math.max(0.5, (along ? a : b) - r), S = Math.max(0.5, (along ? b : a) - r), rows = Math.max(1, Math.ceil((2 * S) / (brush * 0.5)));
  const pts: Pt[] = [], put = (u: number, v: number) => pts.push([Math.min(W - 0.5, Math.max(0.5, cx + (along ? u : v))), Math.min(H - 0.5, Math.max(0.5, cy + (along ? v : u)))]);
  for (let q = 0; q <= rows; q++) { const v = -S + (2 * S * q) / rows, w = Math.max(0.5, L * Math.sqrt(Math.max(0, 1 - (v / S) ** 2))), d = q % 2 ? -1 : 1; put(-w * d, v); put(w * d, v); }
  return { pts, brush };
}
/** Distance from a pixel's centre to the painted area's edge; negative inside. */
function outside(x: number, y: number, k: Stroke): number {
  let m = Infinity;
  for (let j = 1; j < k.pts.length; j++) { const [ax, ay] = k.pts[j - 1]!, [bx, by] = k.pts[j]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }
  return m - k.brush / 2;
}
/** Compares the picture before and after at full size, from exact exports (exact.ts): how much of each spot visibly changed (at least 1 of 255),
 *  and the farthest pixel outside the brush with any difference at all, however small. */
export async function checkRemoval(before: string, after: string, strokes: Stroke[]): Promise<{ changed: number[]; farthest: number; stray: number; strays?: Stray }> {
  const A = await exact(before), B = await exact(after);
  if (A.W !== B.W || A.H !== B.H || A.level !== B.level) throw new Error('the pictures before and after differ in size or bit depth');
  const changed = strokes.map(() => 0), box: Stray['box'] = [A.W, A.H, -1, -1]; let farthest = 0, stray = 0, most = 0;
  for (let y = 0, i = 0; y < A.H; y++) for (let x = 0; x < A.W; x++, i += 3) {
    const v = Math.max(Math.abs(A.d[i]! - B.d[i]!), Math.abs(A.d[i + 1]! - B.d[i + 1]!), Math.abs(A.d[i + 2]! - B.d[i + 2]!)); if (!v) continue;
    let m = Infinity; strokes.forEach((k, n) => { const q = outside(x + 0.5, y + 0.5, k); if (q < 3 && v >= A.level) changed[n]!++; m = Math.min(m, q); });
    if (m > farthest) farthest = m;
    if (m > 3) { stray++; most = Math.max(most, v / A.level); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  }
  return { changed, farthest: Math.round(farthest * 10) / 10, stray, ...(stray ? { strays: { count: stray, most, box } } : {}) };
}

/** Photoshop side. Everything above the retouching layer is hidden while the tool samples, then shown again. */
export const REMOVE_JS = `
function pbRead(f){ var g = new File(f); g.encoding = 'BINARY'; if (!g.open('r')) throw new Error('stroke data missing'); var t = g.read(); g.close(); return t; }
function pbTool(n){ var r = new ActionReference(); r.putClass(s(n)); var x = new ActionDescriptor(); x.putReference(s('null'), r); executeAction(s('select'), x, DialogModes.NO); }
function pbBrush(n){ var r = new ActionReference(); r.putEnumerated(s('brush'), s('ordinal'), s('targetEnum')); var x = new ActionDescriptor(); x.putReference(s('null'), r); var b = new ActionDescriptor(); b.putUnitDouble(s('masterDiameter'), s('pixelsUnit'), n); x.putObject(s('to'), s('brush'), b); executeAction(s('set'), x, DialogModes.NO); }
function pbStroke(f, size){ pbBrush(size); var a = new ActionDescriptor(), r = new ActionReference(); r.putClass(s('removeTool')); a.putReference(s('null'), r);
  var en = function(k, v){ a.putEnumerated(s(k), s(k), s(v)); }; en('selectionMode', 'selectionModeAdd'); en('useGenerativeAIMode', 'useGenerativeAIDoNotUse'); en('useGenerativeAIProcessing', 'useGenerativeAIProcessingDevice'); en('removalArea', 'selectedArea');
  a.putBoolean(s('sampleAllLayers'), true); a.putBoolean(s('outputToNewLayer'), false); a.putData(s('toolRecordingData'), pbRead(f)); executeAction(s('toolRecording'), a, DialogModes.NO); }
function pbRemove(d, R, K){
  if (d.mode !== DocumentMode.RGB) throw new Error('the document is not RGB');
  var i, n = d.layers.length, low = -1; // the lowest layer that is not plain pixels: the retouching goes below it
  for (i = n - 1; i >= 0; i--) { var l = d.layers[i]; if (l.typename === 'ArtLayer' && l.grouped) throw new Error('the layer ' + l.name + ' is clipped to the one below it, so a retouching layer cannot be placed safely');
    if (low < 0 && (l.typename !== 'ArtLayer' || l.kind !== LayerKind.NORMAL)) low = i; }
  if (low === n - 1) throw new Error('there is no pixel layer at the bottom of the document');
  var top = d.layers[low + 1], t = top.name === 'Retouch' && !top.isBackgroundLayer && top.blendMode === BlendMode.NORMAL && top.opacity > 99.9 && top.fillOpacity > 99.9 && !top.allLocked ? top : null; R.made = !t;
  d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  if (!t) { d.activeLayer = top; t = d.artLayers.add(); t.name = 'Retouch'; t.move(top, ElementPlacement.PLACEBEFORE); } // add() puts it at the top, not above the active layer
  var hid = [], was = app.currentTool, err = null;
  try {
    for (i = 0; i < d.layers.length && d.layers[i] !== t; i++) if (d.layers[i].visible) { d.layers[i].visible = false; hid.push(d.layers[i]); }
    d.activeLayer = t; if (d.activeLayer !== t) throw new Error('the retouching layer could not be selected');
    app.runMenuItem(s('actualPixels')); pbTool('removeTool'); R.ms = [];
    for (i = 0; i < K.length; i++) { var t0 = new Date().getTime(); pbStroke(K[i].file, K[i].brush); R.ms.push(new Date().getTime() - t0); }
  } catch (e) { err = e; }
  for (i = 0; i < hid.length; i++) hid[i].visible = true;
  try { app.currentTool = was; } catch (e) {} try { app.runMenuItem(s('fitOnScreen')); } catch (e) {}
  if (err) throw err;
  R.hid = hid.length; R.above = []; for (i = 0; i < d.layers.length && d.layers[i] !== t; i++) R.above.push(d.layers[i].name); if (R.above.length !== low + 1) throw new Error('the retouching layer is not directly below the adjustments'); R.below = d.layers[i + 1].name;
}`;
