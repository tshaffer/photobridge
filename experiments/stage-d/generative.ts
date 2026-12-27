// Photoshop's Generative Fill for remove_object. THE ONLY PART OF PHOTOBRIDGE THAT SENDS PICTURE DATA TO ADOBE: only pbGenerate does,
// and Session.removeObject calls it only with a code Ted approved for that one removal. Findings: docs/REMOVE_OBJECT.md.
// The command ("syntheticFill") is undocumented; its format comes from the action Adobe ships in Photoshop 28.1 (Essentials.atn),
// with an empty prompt and Adobe's own model (service "clio"). It returns up to three alternatives in one smart object with a mask.
// Choosing between them (selectGeneratedVariation) is local: nothing is sent.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { exact, type Stray } from './exact.ts';
import { TRIALS } from './store.ts';

export const REMOVED = 'Removed: ';
export const MAX_SELECTED = 35; // % of the image
/** How far outside the selection the fill may change pixels: Photoshop's own mask reaches about 11 px further, to blend the edge. */
export const MARGIN = 40;

/** Tests only, and never with the real session folder: stands in for Adobe's server, so failures can be tested without uploads or credits. */
export function fakeFill(): string | null { const f = process.env.PB_TEST_FILL; if (!f || TRIALS.endsWith('PhotoBridgeTrials/stage-d')) return null;
  return f.startsWith('@') ? readFileSync(f.slice(1), 'utf-8').trim() || 'ok' : f; } // @file: read each time, and an unreadable file is an error, never a real upload

/** Adobe's own models. Photoshop also offers partners' (Google's Gemini and Nano Banana, FLUX, GPT Image); PhotoBridge promises Ted those are not used. */
const ADOBE_MODELS = ['me_md', 'clio1', 'clio3', 'clio4'];
/** Photoshop uses the model last chosen in its own Generative Fill bar, whatever a script asks for (asked for clio4, it answered me_md).
 *  Its preferences file has that choice, as last saved; null if it can't be found there. Checked before sending, and the model actually used is checked afterwards. */
export function chosenModel(file = process.env.PB_TEST_PREFS ?? path.join(homedir(), 'Library/Preferences/Adobe Photoshop 2027 Settings/Adobe Photoshop 2027 Prefs.psp')): string | null {
  if (!existsSync(file)) return null;
  const m = /in_painting(?:TXET|TEXT)[^\w]*(\w+)/.exec(readFileSync(file).toString('latin1').replaceAll('\0', '')); return m ? m[1]! : null;
}
export const isAdobeModel = (m: string | null | undefined) => !!m && ADOBE_MODELS.includes(m);

export const GENERATE_JS = `
function pbStackTop(d){ // index of the lowest layer that is neither plain pixels nor an earlier removal; the new layer goes below it
  var n = d.layers.length, low = -1;
  for (var i = n - 1; i >= 0; i--) { var l = d.layers[i]; if (l.typename === 'ArtLayer' && l.grouped) throw new Error('the layer ' + l.name + ' is clipped to the one below it, so the new layer cannot be placed safely');
    if (low < 0 && !(l.typename === 'ArtLayer' && (l.kind === LayerKind.NORMAL || l.name.indexOf('${REMOVED}') === 0))) low = i; }
  if (low === n - 1) throw new Error('there is no pixel layer at the bottom of the document');
  return low; }
function pbFill(d){ var a = new ActionDescriptor(), r = new ActionReference(); r.putEnumerated(c('Dcmn'), c('Ordn'), c('Trgt')); a.putReference(c('null'), r);
  a.putInteger(c('DocI'), d.id); a.putInteger(c('LyrI'), d.activeLayer.id); a.putString(s('prompt'), ''); a.putString(s('serviceID'), 'clio'); a.putEnumerated(s('workflowType'), s('genWorkflow'), s('in_painting'));
  var o = new ActionDescriptor(), k = new ActionDescriptor(); k.putString(s('gi_PROMPT'), ''); k.putString(s('gi_MODE'), 'ginp'); k.putInteger(s('gi_SEED'), -1); k.putInteger(s('gi_NUM_STEPS'), -1); k.putInteger(s('gi_GUIDANCE'), 6); k.putInteger(s('gi_SIMILARITY'), 0);
  k.putBoolean(s('gi_CROP'), false); k.putBoolean(s('gi_DILATE'), false); k.putInteger(s('gi_CONTENT_PRESERVE'), 0); k.putBoolean(s('gi_ENABLE_PROMPT_FILTER'), true); k.putBoolean(s('dualCrop'), true);
  o.putObject(s('clio'), s('clio'), k); a.putObject(s('serviceOptionsList'), s('null'), o); a.putString(s('serviceVersion'), 'me_md');
  var m = new ActionDescriptor(); m.putString(s('in_painting'), 'me_md'); a.putObject(s('workflow_to_active_service_identifier_map'), s('null'), m);
  var x = executeAction(s('syntheticFill'), a, DialogModes.NO); return x.hasKey(s('serviceVersion')) ? x.getString(s('serviceVersion')) : 'unknown'; }
function pbFakeFill(d, how, M){ if (how === 'slow') $.sleep(20000); var l = d.activeLayer.duplicate(); d.activeLayer = l; if (how === 'stray' || how === 'faint') d.selection.deselect(); l.applyGaussianBlur(60);
  if (how === 'error') throw new Error('test: the server refused');
  if (how !== 'stray') { var F = null; if (how === 'faint') { // also lets 2% of the change through in the bottom right corner
      var W = d.width.as('px'), H = d.height.as('px'), g = new SolidColor(); g.rgb.red = g.rgb.green = g.rgb.blue = 6; F = M.duplicate(); d.activeChannels = [F]; d.selection.select([[W-60,H-60],[W,H-60],[W,H],[W-60,H]], SelectionType.REPLACE, 0, false); d.selection.fill(g, ColorBlendMode.NORMAL, 100, false); d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]]; d.activeLayer = l; }
    d.selection.load(F || M, SelectionType.REPLACE); if (F) F.remove(); var k = new ActionDescriptor(), r = new ActionReference(); k.putClass(c('Nw  '), c('Chnl')); r.putEnumerated(c('Chnl'), c('Chnl'), c('Msk ')); k.putReference(c('At  '), r); k.putEnumerated(c('Usng'), c('UsrM'), c('RvlS')); executeAction(c('Mk  '), k, DialogModes.NO); }
  executeAction(s('newPlacedLayer'), undefined, DialogModes.NO); }
function pbGenerate(d, R, mask, name, fake){
  if (d.mode !== DocumentMode.RGB) throw new Error('the document is not RGB');
  for (var i = 0; i < d.layers.length; i++) if (d.layers[i].name === name) throw new Error('there is already a layer named ' + name);
  var M = needMask(d, mask), n = d.layers.length, low = pbStackTop(d), hid = [], err = null, ids = {}, t0 = new Date().getTime();
  for (i = 0; i < n; i++) ids[d.layers[i].id] = true;
  d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  try {
    // Adjustments are hidden while the fill is made, or it would be adjusted twice.
    for (i = 0; i <= low; i++) if (d.layers[i].visible) { d.layers[i].visible = false; hid.push(d.layers[i]); }
    d.activeLayer = d.layers[low + 1]; d.selection.load(M, SelectionType.REPLACE); if (!selBounds(d)) throw new Error('the mask is empty');
    if (fake) { pbFakeFill(d, fake, M); R.model = fake === 'partner' ? 'nano_banana_2' : 'me_md'; } else R.model = pbFill(d);
    if (d.layers.length !== n + 1) throw new Error('Photoshop did not make exactly one new layer');
    var t = null; for (i = 0; i < d.layers.length; i++) if (!ids[d.layers[i].id]) t = d.layers[i];
    if (!t && fake) t = d.activeLayer; if (!t) throw new Error('the generated layer was not found');
    t.name = name; if (d.layers[low + 1] !== t) t.move(d.layers[low + 2 > n ? n : low + 1], ElementPlacement.PLACEBEFORE);
  } catch (e) { err = e; }
  for (i = 0; i < hid.length; i++) hid[i].visible = true;
  if (err) throw err;
  d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
  if (d.layers[low + 1].name !== name) throw new Error('the generated layer is not directly below the adjustments'); R.ms = new Date().getTime() - t0; }
function pbAlternative(d, R, name, index){ var t = null; for (var i = 0; i < d.layers.length; i++) if (d.layers[i].name === name) t = d.layers[i]; if (!t) throw new Error('the generated layer is missing');
  d.activeLayer = t; var a = new ActionDescriptor(), r = new ActionReference(); r.putEnumerated(c('Lyr '), c('Ordn'), c('Trgt')); a.putReference(c('null'), r); a.putInteger(s('index'), index);
  executeAction(s('selectGeneratedVariation'), a, DialogModes.NO); }`;

/** Where the fill may change the picture: the selection, widened by MARGIN. 255 = allowed. */
export async function allowedArea(maskFile: string): Promise<{ d: Buffer; W: number; H: number }> {
  const { data, info } = await sharp(maskFile, { limitInputPixels: false }).removeAlpha().extractChannel(0).threshold(2).raw().toBuffer({ resolveWithObject: true }), { width: W, height: H } = info;
  // Widen by MARGIN px in x, then in y (a square neighbourhood).
  const pass = (src: Buffer, along: number, step: number, lines: number, jump: number) => { const out = Buffer.alloc(src.length);
    for (let l = 0; l < lines; l++) { let last = -1e9; for (let i = 0; i < along; i++) { const p = l * jump + i * step; if (src[p]) last = i; if (i - last <= MARGIN) out[p] = 255; } last = 1e9; for (let i = along - 1; i >= 0; i--) { const p = l * jump + i * step; if (src[p]) last = i; if (last - i <= MARGIN) out[p] = 255; } } return out; };
  return { d: pass(pass(data, W, 1, H, W), H, W, W, 1), W, H };
}
/** Compares the whole picture before and after, from exact exports (exact.ts). Inside the allowed area: pixels changed by at least 1 of 255, and
 *  their mean change (0 to 255). Outside it: every pixel with any difference at all, however small. */
export async function checkFill(before: string, after: string, area: { d: Buffer; W: number; H: number }): Promise<{ inside: number; outside: number; mean: number; stray?: Stray }> {
  const A = await exact(before), B = await exact(after);
  if (A.W !== B.W || A.H !== B.H || A.W !== area.W || A.H !== area.H || A.level !== B.level) throw new Error('the pictures before and after differ in size or bit depth');
  let inside = 0, outside = 0, sum = 0, most = 0; const box: Stray['box'] = [A.W, A.H, -1, -1];
  for (let i = 0, p = 0; i < area.d.length; i++, p += 3) {
    const r = Math.abs(A.d[p]! - B.d[p]!), g = Math.abs(A.d[p + 1]! - B.d[p + 1]!), b = Math.abs(A.d[p + 2]! - B.d[p + 2]!), m = Math.max(r, g, b); if (!m) continue;
    if (area.d[i]) { if (m >= A.level) { inside++; sum += (r + g + b) / 3 / A.level; } continue; }
    outside++; most = Math.max(most, m / A.level); const x = i % A.W, y = (i / A.W) | 0; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return { inside, outside, mean: inside ? sum / inside : 0, ...(outside ? { stray: { count: outside, most, box } } : {}) };
}
