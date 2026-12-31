// The Stage D editing session: one disposable copy of one slide, edited first through its Camera Raw sidecar, then
// (after an explicit transition) in a Photoshop working document. Every Photoshop change goes through the Guard.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { APP, Blocked, Busy, Guard, q, Refused, type DocState } from './guard.ts';
import { writeGradient, type Gradient } from './gradient.ts';
import { evenEdge, matchCurves, polygonMask, rangeMask, readBase, readMask, typical, writeMask, type Base, type Polygon, type Range } from './tone.ts';
import { nefShape } from './nef.ts';
import { changeGeometry, delA, displayedSize, effectiveValue, fmt, framing, getA, getTop, keepAdobeColor, masksIn, readCrop, setA, setFrame, setLens, setTop, SLIDE_FRAME, SLIDERS, writeCrop } from './sidecar.ts';
import { checkRemoval, REMOVE_JS, spotStroke, strokeData, type Spot } from './remove.ts';
import { record, rows, TRIALS } from './store.ts';
import { notesFor } from './notes.ts';
import { nikonTags } from './nef.ts';
import { NOISE_JS, NOISE_SUFFIX } from './noise.ts';
import { allowedArea, checkFill, chosenModel, fakeFill, isAdobeModel, GENERATE_JS, MARGIN, MAX_SELECTED, REMOVED } from './generative.ts';
import { describeFraming, framingReport, sinceDelivered, type FramingReport } from './framing-report.ts';
import { acrOf, camera, copyAcr, profileOf, savedSettings, savedWhere, throwaway, WINDOW_MARK } from './handedit.ts';
import { asIs } from './quiet.ts';
import { strayText } from './exact.ts';
import { freeName, names, place, placeText, replaceIfUnchanged, roots, type Placed, waitingReturns } from './delivery.ts';

export class Problem extends Error {}
export const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
sharp.cache(false); // libvips caches decoded files by path: a re-written file would be read stale
const MiB = 1 << 20;
/** Camera Raw's current process. Without it, a sidecar holding settings such as Sharpness is read as the 2003 process (5.0), which ignores the 2012 tone sliders. */
export const PROCESS_VERSION = '15.4';
/** Photo metadata carried into the exported JPEG (plus all GPS tags). */
const META = ['EXIF:DateTimeOriginal', 'EXIF:CreateDate', 'EXIF:OffsetTimeOriginal', 'EXIF:OffsetTime', 'EXIF:OffsetTimeDigitized', 'EXIF:SubSecTimeOriginal', 'EXIF:Make', 'EXIF:Model', 'EXIF:LensMake', 'EXIF:LensModel', 'EXIF:FNumber', 'EXIF:ExposureTime', 'EXIF:ISO', 'EXIF:FocalLength', 'EXIF:FocalLengthIn35mmFormat'];
/** Whether a metadata value survived. EXIF stores positions and exposure values as fractions, so re-saving may round them
 *  invisibly: allowed are 1 cm of altitude, 1e-7 degrees (about 1 cm) of position, and a millionth of other numbers. Text and dates must match exactly. */
export function sameTag(tag: string, a: unknown, b: unknown): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return String(a) === String(b);
  return Math.abs(a - b) <= (tag === 'GPSAltitude' ? 0.01 : /^GPS(Latitude|Longitude)$/.test(tag) ? 1e-7 : Math.abs(a) * 1e-6);
}
/** Bit depth from the PSD file header (exiftool doesn't report it for PSDs): bytes 22-23, after signature, version, reserved, channels, height and width. */
function psdBits(f: string): number | string {
  const b = Buffer.alloc(26), fd = openSync(f, 'r');
  try { readSync(fd, b, 0, 26, 0); } finally { closeSync(fd); }
  return b.toString('latin1', 0, 4) === '8BPS' ? b.readUInt16BE(22) : 'unknown';
}
/** Ted compares by stepping back in Photoshop's history; the later steps stay (greyed) until anything new is done, which would discard them. */
/** Whether the document has moved from PhotoBridge's last step. Names repeat (two "Remove Tool" steps), so its position counts too. */
function moved(d: { stateIndex: number; state: string }, ps: { state: string; index?: number }): boolean {
  return d.state !== ps.state || (ps.index !== undefined && d.stateIndex !== ps.index);
}
function steppedBack(d: { stateIndex: number; history: string[]; state: string }, expected?: number): string | null {
  // PhotoBridge's own undo also leaves a greyed later step, so compare with the step PhotoBridge expects when it knows it.
  if (d.stateIndex < 0 || d.stateIndex >= (expected ?? d.history.length - 1)) return null;
  return `Photoshop is showing an earlier history step ("${d.state}", step ${d.stateIndex + 1} of ${d.history.length}); PhotoBridge's latest is step ${(expected ?? d.history.length - 1) + 1}, "${d.history[expected ?? d.history.length - 1]}". Ted may be comparing by going back in history: ask him to click the last step in the History panel before you continue, and not to do anything else while he is on an earlier step. Nothing was changed.`;
}
export const MAX_IMAGE = 2.9 * MiB; // encoded, per image; Stage B kept each response under 3 MiB
const MAX_REMOVAL = 3; // % of the image per remove_spots call
const DUSTMAGIC = '/Applications/DustMagic.app';

export interface Ellipse { x: number; y: number; w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
/** Two masks made together that shared pixels. share: of the smaller mask, 0 to 1; area: where, % of the image (left, top, width, height). */
export interface Overlap { share: number; names: [string, string]; area: [number, number, number, number]; text: string }
export interface MaskInfo { name: string; coverage: number; area?: number; notes?: Overlap[]; bounds: [number, number, number, number] }
export interface EdgeRefine { radius: number; smart: boolean; smooth: number; contrast: number; shift: number }
export interface Revision { n: number; label: string; xml: string; at: string }
export interface State {
  /** arw: the session's copy of the source file (an ARW for slides; for photos a HEIC, a Nikon NEF, or the HEIC made from a JPEG or TIFF: flat.ts). slideScanXml: the starting settings (SlideScan's for slides, none for photos). */
  name: string; stem: string; dir: string; arw: string; xmp: string; startArwSha: string; slideScanXml: string;
  /** Absent in slide sessions set up before photo support: slide, ARW, 6000 × 4000, orientation from the sidecar. */
  kind?: 'slide' | 'photo'; raw?: boolean; frame?: { width: number; height: number }; orientation0?: number; source?: string;
  /** NEF: quarter turns Camera Raw adds from Nikon's private data; and whether frame is still the file's own claim, to be settled by the first render. */
  hiddenTurns?: number; frameUnconfirmed?: boolean;
  /** The original's SHA-256 when the session was set up (absent before 2026-12-20: the copy's, startArwSha, is the same by construction).
   *  protect: other existing files fingerprinted at setup, such as finished edits of the same picture, re-checked by verify. */
  sourceSha?: string;
  /** JPEG and TIFF: the exact, read-only copy of the original, for its metadata. arw is then the HEIC made from it. */
  exact?: string; protect?: Array<{ path: string; sha: string; size: number }>;
  /** Pilot step 3. prepared: the copy Tedography prepared, which the session copy was made from. target: where delivery goes
   *  (set by start.ts; sessions without it cannot deliver). pending: the files an approval code covers. */
  prepared?: string;
  /** The prepared copy's own SHA-256, when Lightroom had written into it, so that it differs from the original's (original.ts). */
  preparedSha?: string;
  /** NEF: the JPEG Tedography had when the session started, which the edit will replace. Shown to ChatGPT, never written. */
  libraryJpeg?: string;
  target?: { kind: 'slide'; batchDir: string; workXmp: string; workXmpSha: string } | { kind: 'photo'; working: string; preparedName?: string; assetId?: string; /** NEF: Import replaces the photo's display instead of adding a second photo */ replaces?: boolean };
  /** A NEF photo started from a version Ted chose in Tedography's Display History, or again from the untouched NEF (sitting.ts, chosenStart).
   *  sha: the version's; display: Tedography's file of it, only read; nef: this session's copy of the NEF, for the metadata.
   *  earlier: the JPEG names already used for this photo. exact is then the version, while source and sourceSha stay the NEF's. */
  startedFrom?: { kind: 'original'; earlier: string[] } | { kind: 'version'; sha: string; display: string; nef: string; earlier: string[] };
  /** A delivery in progress: what has been written so far. Left in place if delivery fails or the process dies, so a retry is refused. */
  delivering?: { code: string; at: string; placed: Placed[] } | null;
  pending?: { code: string; jpg: string; jpgSha: string; psd: string | null; psdSha: string | null; rev: number; psState: string | null; at: string; framing?: FramingReport | null;
    /** Issued in a batch while Ted was away: not told to anyone, and refused, until the comparison has been opened for him. */ held?: boolean;
    /** Taken when the finished picture was put away: the full-size picture the comparison shows, and what the document holds. With it, the
     *  picture can be shown, approved and delivered without opening the PSD in Photoshop (Ted's request, 30 Dec 2026). */
    kept?: { after: string; afterSha: string; layers: string[]; channels: string[] } | null } | null;
  delivered?: { at: string; code: string; files: Placed[]; record: string } | null;
  /** A revision of a delivered photo (revise.ts). of: the session it was delivered from; psd: this session's copy of its master PSD (null: none was
   *  delivered); framing: as delivered; earlier: the JPEG names already used for this photo, wherever those files are now. */
  revision?: { of: string; deliveredAt: string; code: string; psd: string | null; framing: FramingReport | null; earlier: string[] };
  /** The large working files were cleared after a verified import (tidy.ts). */
  tidied?: { at: string; files: number; bytes: number; kept: string[] } | null;
  closed?: { at: string; outcome: 'no_edit' | 'cancelled'; reason: string } | null;
  /** Change B: set aside to finish later (the PSD saved, any approval code cancelled). Cleared when resumed. */
  setAside?: { at: string; reason: string } | null;
  /** Camera Raw's window is open for Ted on this throwaway copy (handedit.ts), with the fingerprints it was opened with. */
  hand?: { file: string; xmp: string; fileSha: string; xmpSha: string; at: string; marked: boolean } | null;
  /** Change A/F: when Tedography prepared or exported the picture, and Ted's Edit Queue note (start_editing). */
  preparedAt?: string; note?: string;
  phase: 'raw' | 'photoshop';
  revisions: Revision[]; rev: number; lastSidecarSha: string; acrSha: string | null;
  render: { docId: number; rev: number } | null;
  effective: Record<string, string | null>;
  ps: { docId: number; path: string; state: string; index?: number; fromRev: number; startState: string; /** SHA-256 of the PSD when PhotoBridge saved it to set the session aside */ savedSha?: string;
    /** Resumed without opening the PSD in Photoshop: openParked() opens it as soon as something needs the document. docId means nothing meanwhile. */ parked?: boolean } | null;
  archivedPsds: string[];
  dustmagic: { pid: number; tiff: string; exportedMtime: number; startedAt: number; mode: 'interactive' | 'auto'; report: string | null; base: string } | null;
  counters: { previews: number; exports: number };
  /** remove_object: a removal not yet kept or discarded. base: the document's step before it, for discarding. */
  removal?: Removal | null;
  /** Removals Ted kept: which step undo goes back to, and what the delivery record says about generated content. */
  removals?: Array<{ name: string; layer: string; alternative: number; of: number; keptAt: string; code: string; endState: string; base: { state: string; index: number } }>;
}
export interface Removal {
  name: string; mask: string; layer: string; phase: 'proposed' | 'generating' | 'review'; at: string; coverage: number; bounds: [number, number, number, number];
  /** proposed: approves sending this one removal to Adobe. review: approves keeping the alternative shown. */
  code: string; base: { state: string; index: number }; alternatives: Array<{ n: number; file: string; mean: number }>; shown: number;
  /** when it was sent, ms */ sentAt?: number;
}

const run = (cmd: string, args: string[], timeoutMs = 60000) => new Promise<{ code: number; out: string; err: string }>((res) =>
  execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 16 * MiB }, (e, out, err) => res({ code: e ? (typeof (e as any).code === 'number' ? (e as any).code : 1) : 0, out, err })));

// ---- Photoshop scripts ------------------------------------------------------------------------------------
/** Export from a document: merged duplicate, optional mask overlay, crop or resize, sRGB 8-bit, JPEG or TIFF. */
const EXPORT = `
function exportOne(d, e){
  var dup = d.duplicate('pb_tmp_' + new Date().getTime(), true);
  var ov = e.overlays || [], rgb = function(v){ var k = new SolidColor(); k.rgb.red = v[0]; k.rgb.green = v[1]; k.rgb.blue = v[2]; return k; };
  for (var i = 0; i < ov.length; i++) if (!chanByName(dup, ov[i].name)) { dup.close(SaveOptions.DONOTSAVECHANGES); throw new Error('no mask named ' + ov[i].name); }
  if (e.maskOnly) { dup.selection.selectAll(); dup.selection.fill(rgb([0,0,0])); }
  for (var i = 0; i < ov.length; i++) { dup.selection.load(chanByName(dup, ov[i].name));
    dup.selection.fill(rgb(e.maskOnly ? [255,255,255] : ov[i].rgb), ColorBlendMode.NORMAL, e.maskOnly ? 100 : 45, false); dup.selection.deselect(); }
  dropMasks(dup);
  if (e.region) dup.crop([UnitValue(e.region[0],'px'), UnitValue(e.region[1],'px'), UnitValue(e.region[0]+e.region[2],'px'), UnitValue(e.region[1]+e.region[3],'px')]);
  var w = dup.width.as('px'), h = dup.height.as('px');
  if (e.long) { var s = e.long / Math.max(w,h); if (s < 1) dup.resizeImage(UnitValue(Math.round(w*s),'px'), UnitValue(Math.round(h*s),'px'), undefined, ResampleMethod.BICUBIC); }
  if (e.exact) { var x = new TiffSaveOptions(); x.imageCompression = TIFFEncoding.NONE; x.embedColorProfile = true; x.layers = false; x.alphaChannels = false; x.spotColor = false; dup.saveAs(File(e.exact), x, true); }
  dup.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, false);
  dup.bitsPerChannel = BitsPerChannelType.EIGHT;
  var r = {w: dup.width.as('px'), h: dup.height.as('px')};
  if (e.format === 'jpg') { var o = new JPEGSaveOptions(); o.quality = e.quality || 10; o.embedColorProfile = true; o.formatOptions = FormatOptions.STANDARDBASELINE; dup.saveAs(File(e.path), o, true); }
  else { var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.NONE; t.embedColorProfile = true; t.layers = false; t.alphaChannels = false; t.spotColor = false; dup.saveAs(File(e.path), t, true); }
  dup.close(SaveOptions.DONOTSAVECHANGES);
  return r;
}`;
interface Exp { region?: [number, number, number, number] | null; long?: number | null; path: string; format: 'jpg' | 'tif8'; quality?: number; overlays?: Array<{ name: string; rgb: number[] }>; maskOnly?: boolean;
  /** also saves the same pixels here unconverted, in the document's own colors and bit depth: what checks compare (exact.ts) */ exact?: string }

const AM = `
function setCurve(pts){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putEnumerated(c('AdjL'), c('Ordn'), c('Trgt')); d.putReference(c('null'), r);
  var d2 = new ActionDescriptor(); d2.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindCustom'));
  var l = new ActionList(); var cd = new ActionDescriptor(); var cr = new ActionReference(); cr.putEnumerated(c('Chnl'), c('Chnl'), c('Cmps')); cd.putReference(c('Chnl'), cr);
  var pl = new ActionList(); for (var i=0;i<pts.length;i++){ var p = new ActionDescriptor(); p.putDouble(c('Hrzn'), pts[i][0]); p.putDouble(c('Vrtc'), pts[i][1]); pl.putObject(c('Pnt '), p); }
  cd.putList(c('Crv '), pl); l.putObject(c('CrvA'), cd); d2.putList(c('Adjs'), l); d.putObject(c('T   '), c('Crvs'), d2); executeAction(c('setd'), d, DialogModes.NO); }
/** One curve for each of red, green and blue. */
function setCurves3(P){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putEnumerated(c('AdjL'), c('Ordn'), c('Trgt')); d.putReference(c('null'), r);
  var d2 = new ActionDescriptor(); d2.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindCustom')); var l = new ActionList(), N = ['Rd  ', 'Grn ', 'Bl  '];
  for (var k=0;k<3;k++){ var cd = new ActionDescriptor(), cr = new ActionReference(); cr.putEnumerated(c('Chnl'), c('Chnl'), c(N[k])); cd.putReference(c('Chnl'), cr);
    var pl = new ActionList(); for (var i=0;i<P[k].length;i++){ var p = new ActionDescriptor(); p.putDouble(c('Hrzn'), P[k][i][0]); p.putDouble(c('Vrtc'), P[k][i][1]); pl.putObject(c('Pnt '), p); }
    cd.putList(c('Crv '), pl); l.putObject(c('CrvA'), cd); }
  d2.putList(c('Adjs'), l); d.putObject(c('T   '), c('Crvs'), d2); executeAction(c('setd'), d, DialogModes.NO); }
function makeAdj(name, cls){ var m = new ActionDescriptor(); var r = new ActionReference(); r.putClass(c('AdjL')); m.putReference(c('null'), r);
  var u = new ActionDescriptor(); u.putString(c('Nm  '), name); var t = new ActionDescriptor();
  if (cls === 'Crvs' || cls === 'HStr') t.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindDefault'));
  u.putObject(c('Type'), c(cls), t); m.putObject(c('Usng'), c('AdjL'), u); executeAction(c('Mk  '), m, DialogModes.NO); }
function setHueSat(sat){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putEnumerated(c('AdjL'), c('Ordn'), c('Trgt')); d.putReference(c('null'), r);
  var d2 = new ActionDescriptor(); d2.putEnumerated(s('presetKind'), s('presetKindType'), s('presetKindCustom')); d2.putBoolean(c('Clrz'), false);
  var l = new ActionList(); var a = new ActionDescriptor(); a.putInteger(c('H   '), 0); a.putInteger(c('Strt'), sat); a.putInteger(c('Lght'), 0); l.putObject(c('Hst2'), a);
  d2.putList(c('Adjs'), l); d.putObject(c('T   '), c('HStr'), d2); executeAction(c('setd'), d, DialogModes.NO); }
function setColorBalance(mid){ var d = new ActionDescriptor(); var r = new ActionReference(); r.putEnumerated(c('AdjL'), c('Ordn'), c('Trgt')); d.putReference(c('null'), r);
  var d2 = new ActionDescriptor(); var z = function(v){ var L = new ActionList(); L.putInteger(v[0]); L.putInteger(v[1]); L.putInteger(v[2]); return L; };
  d2.putList(c('ShdL'), z([0,0,0])); d2.putList(c('MdtL'), z(mid)); d2.putList(c('HghL'), z([0,0,0])); d2.putBoolean(c('PrsL'), true);
  d.putObject(c('T   '), c('ClrB'), d2); executeAction(c('setd'), d, DialogModes.NO); }
function ellipses(d, ell, W, H){ for (var k = 0; k < ell.length; k++) { var e = new ActionDescriptor(); var rf = new ActionReference(); rf.putProperty(c('Chnl'), c('fsel')); e.putReference(c('null'), rf);
  var o = new ActionDescriptor(); var x = ell[k];
  o.putUnitDouble(c('Top '), c('#Pxl'), (x.y - x.h/2) * H / 100); o.putUnitDouble(c('Left'), c('#Pxl'), (x.x - x.w/2) * W / 100);
  o.putUnitDouble(c('Btom'), c('#Pxl'), (x.y + x.h/2) * H / 100); o.putUnitDouble(c('Rght'), c('#Pxl'), (x.x + x.w/2) * W / 100);
  e.putObject(c('T   '), c('Elps'), o); e.putBoolean(c('AntA'), true); executeAction(k === 0 ? c('setd') : c('AddT'), e, DialogModes.NO); } }
function skinTones(fuzz){ var x = new ActionDescriptor(); x.putInteger(c('Fzns'), fuzz); x.putEnumerated(c('Clrs'), c('Clrs'), s('skinTone'));
  x.putBoolean(s('UseFacesKey'), true); x.putInteger(s('colorModel'), 0); executeAction(c('ClrR'), x, DialogModes.NO); }
var PB_MAX = 0, PB_COV = 0; // the mask last stored: strongest level (0-255), and unrounded coverage (%)
function storeAs(d, n){ var old = chanByName(d, n); if (old) old.remove(); var ch = d.channels.add(); ch.name = n; d.selection.store(ch); d.selection.deselect();
  ch.visible = true; var hgm = ch.histogram; ch.visible = false; d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]]; var tot = 0, sum = 0; PB_MAX = 0; for (var i=0;i<256;i++){ if (hgm[i]) PB_MAX = i; tot += hgm[i]; sum += hgm[i]*i; } PB_COV = 100*sum/(255*tot); return Math.round(10*PB_COV)/10; }
// Photoshop's own selections. They replace the current selection and look at the visible image (all layers).
function requireDevice(){ var v = null; try { var r = new ActionReference(); r.putProperty(s('property'), s('imageProcessingPrefs')); r.putEnumerated(s('application'), s('ordinal'), s('targetEnum'));
    v = typeIDToStringID(executeActionGet(r).getObjectValue(s('imageProcessingPrefs')).getEnumerationValue(s('imageProcessingSelectSubjectPrefs'))); } catch (e) {}
  if (v !== 'imageProcessingModeDevice') throw new Error('Photoshop is not set to run Select Subject on this Mac (Settings > Image Processing > Select Subject must be Device), so the photo might be sent to Adobe. Ask Ted'); }
function autoSelect(id, what){ var a = new ActionDescriptor(); a.putBoolean(s('sampleAllLayers'), true); try { executeAction(s(id), a, DialogModes.NO); } catch (e) { throw new Error('Photoshop found no ' + what + ' in this image'); } }
function objectSelect(b, W, H){ var a = new ActionDescriptor(), r = new ActionReference(); r.putProperty(s('channel'), s('selection')); a.putReference(s('null'), r);
  var x = new ActionDescriptor(), u = s('pixelsUnit'); x.putUnitDouble(s('top'), u, b.y*H/100); x.putUnitDouble(s('left'), u, b.x*W/100); x.putUnitDouble(s('bottom'), u, Math.min(H, (b.y+b.h)*H/100)); x.putUnitDouble(s('right'), u, Math.min(W, (b.x+b.w)*W/100));
  a.putObject(s('to'), s('rectangle'), x); a.putBoolean(s('deepSelect'), true); a.putBoolean(s('sampleAllLayers'), true); executeAction(s('set'), a, DialogModes.NO); }
/** Select and Mask's edge controls, without its window. */
function refineEdge(p){ var a = new ActionDescriptor(), px = s('pixelsUnit'), pc = s('percentUnit');
  a.putUnitDouble(s('refineEdgeBorderRadius'), px, p.radius); a.putUnitDouble(s('refineEdgeBorderContrast'), pc, p.contrast); a.putInteger(s('refineEdgeSmooth'), p.smooth); a.putUnitDouble(s('refineEdgeFeatherRadius'), px, 0); a.putUnitDouble(s('refineEdgeChoke'), pc, p.shift);
  a.putBoolean(s('refineEdgeAutoRadius'), p.smart); a.putBoolean(s('refineEdgeDecontaminate'), false); a.putEnumerated(s('refineEdgeOutput'), s('refineEdgeOutput'), s('selectionOutputToSelection')); executeAction(s('refineSelectionEdge'), a, DialogModes.NO); }
function needMask(d, n){ var ch = chanByName(d, n); if (!ch) throw new Error('no mask named ' + n); return ch; }
/** Grow, soften and store the current selection; R gets coverage (%) and bounds (% of the image: left, top, right, bottom). */
function keep(d, n, grow, feather, W, H){ if (!selBounds(d)) throw new Error('nothing was selected for ' + n);
  if (grow > 0) d.selection.expand(UnitValue(grow, 'px')); if (grow < 0) d.selection.contract(UnitValue(-grow, 'px')); if (feather > 0) d.selection.feather(UnitValue(feather, 'px'));
  var b = selBounds(d); if (!b) throw new Error('the mask ' + n + ' would be empty'); var cov = storeAs(d, n); if (PB_MAX < 64) throw new Error('nothing is left in ' + n + ' but faint edges (no pixel is even a quarter selected)');
  var f = function(v, t){ return Math.round(1000*v/t)/10; }; return {name: n, coverage: cov, area: PB_COV, bounds: [f(b[0],W), f(b[1],H), f(b[2],W), f(b[3],H)]}; }
/** Masks made together that overlap by more than an edge: a box that holds (part of) a second person selects them too. The shared
 *  part is left in the smaller mask and taken out of the larger one, and reported. */
function separate(d, M, fix, W, H){ var notes = [];
  for (var i = 0; i < M.length; i++) for (var j = i + 1; j < M.length; j++) { var a = M[i].bounds, b = M[j].bounds; if (a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3]) continue;
    d.selection.load(needMask(d, M[i].name), SelectionType.REPLACE); d.selection.load(needMask(d, M[j].name), SelectionType.INTERSECT); var sb = selBounds(d); if (!sb) { d.selection.deselect(); continue; }
    storeAs(d, 'PB tmp'); var both = PB_COV; chanByName(d, 'PB tmp').remove(); var big = M[i].area >= M[j].area ? i : j, small = big === i ? j : i, share = both / M[small].area; if (share < 0.02) continue;
    if (fix) { d.selection.load(needMask(d, M[big].name), SelectionType.REPLACE); d.selection.load(needMask(d, M[small].name), SelectionType.DIMINISH); var k = keep(d, M[big].name, 0, 0, W, H); M[big] = k;
      notes.push({share: share, names: [M[big].name, M[small].name], area: [100*sb[0]/W, 100*sb[1]/H, 100*(sb[2]-sb[0])/W, 100*(sb[3]-sb[1])/H], text: '"' + M[big].name + '" also covered ' + Math.round(100*share) + '% of "' + M[small].name + '"; that part was taken out of "' + M[big].name + '".'}); }
    else notes.push({share: share, names: [M[big].name, M[small].name], area: [100*sb[0]/W, 100*sb[1]/H, 100*(sb[2]-sb[0])/W, 100*(sb[3]-sb[1])/H], text: '"' + M[i].name + '" and "' + M[j].name + '" overlap by ' + Math.round(100*share) + '% of the smaller one (left as they are).'}); }
  return notes; }
function selBounds(d){ try { var b = d.selection.bounds; return [b[0].as('px'), b[1].as('px'), b[2].as('px'), b[3].as('px')]; } catch (e) { return null; } }
function adjLayers(d){ var a = []; for (var i=0;i<d.layers.length;i++){ var l = d.layers[i]; a.push({name: l.name, kind: String(l.kind), visible: l.visible}); } return a; }`;

// ---- The session ------------------------------------------------------------------------------------------
export class Session {
  g = new Guard();
  s: State;
  private busy: string | null = null;
  constructor(public file: string) {
    this.s = JSON.parse(readFileSync(file, 'utf-8'));
    setFrame(this.s.frame ?? SLIDE_FRAME, this.s.hiddenTurns);
    // Sessions started before the process-version fix: record the fix as a revision of its own.
    if (this.s.phase === 'raw' && getA(this.xml, 'crs:ProcessVersion') === null && this.s.rev > 0 && existsSync(this.s.xmp) && sha(this.s.xmp) === this.s.lastSidecarSha) {
      this.addRevision(`Camera Raw process version ${PROCESS_VERSION} (PhotoBridge fix: earlier renders used the 2003 process, which ignored exposure, contrast, highlights, shadows, whites, blacks, texture and dehaze)`, setA(this.xml, 'crs:ProcessVersion', PROCESS_VERSION));
      record('fixes.jsonl', { session: this.s.name, fix: 'process version added', rev: this.s.rev });
    }
  }
  static active(): Session {
    const p = path.join(TRIALS, 'active.json');
    if (!existsSync(p)) throw new Problem('No Stage D session is set up.');
    const { session } = JSON.parse(readFileSync(p, 'utf-8'));
    return new Session(path.join(TRIALS, session, 'state.json'));
  }
  save() { writeFileSync(this.file, JSON.stringify(this.s, null, 1)); }
  /** Open through Camera Raw so the sidecar applies. A RAW file always goes through it; a HEIC only when told to (otherwise Photoshop opens it directly, 8-bit, whenever the settings are all defaults). A JPEG or TIFF is opened as its HEIC copy. */
  openJs(file: string) { return this.s.raw === false ? `pbOpen(File(${q(file)}), new CameraRAWOpenOptions())` : `pbOpen(File(${q(file)}))`; }
  get orientation0() { return this.s.orientation0 ?? 1; }
  /** The slider as this file type uses it: photos have relative warmth and tint, RAW files kelvin temperature and tint. */
  slider(name: string) {
    const sl = SLIDERS[name]; if (!sl) throw new Problem(`Unknown setting "${name}".`);
    const photo = this.s.raw === false;
    if (photo && name === 'temperature') throw new Problem('This photo is a finished picture (HEIC, JPEG or TIFF), not a RAW file: Camera Raw has no kelvin temperature for it. Use warmth (-100 to +100) instead. Nothing was changed.');
    if (!photo && name === 'warmth') throw new Problem('warmth is for HEIC, JPEG and TIFF photos; this is a RAW file: use temperature (kelvin). Nothing was changed.');
    return photo && name === 'tint' ? { ...sl, key: 'IncrementalTint', min: -100, max: 100 } : sl;
  }
  /** The file whose metadata the finished JPEG gets: the session's exact copy of the original, or, once the working files are cleared, the original itself (checkOriginals says whether it is unchanged). */
  get metaSource() { const f = this.s.startedFrom, own = f?.kind === 'version' ? f.nef : this.s.exact ?? this.s.arw; return this.s.delivered && this.s.source && !existsSync(own) ? this.s.source : own; }
  get xml() { return this.s.revisions[this.s.rev]!.xml; }
  p(...parts: string[]) { return path.join(this.s.dir, ...parts); }

  /** One Photoshop-using operation at a time; a second is refused rather than queued. */
  async exclusive<T>(what: string, fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Blocked(`PhotoBridge is still working on "${this.busy}". Try again when it has finished.`);
    this.busy = what;
    try { return await fn(); } finally { this.busy = null; }
  }

  // ---- Sidecar revisions (RAW phase) ----
  /** Detects a sidecar changed outside PhotoBridge (Ted in Camera Raw) and adopts it as a revision. Checks the .acr when an AI mask depends on it. */
  checkSidecar(): string[] {
    const notes: string[] = [];
    const now = existsSync(this.s.xmp) ? sha(this.s.xmp) : null;
    if (now === null && this.s.raw === false && sha(this.s.arw) !== this.s.startArwSha) throw new Problem(`${path.basename(this.s.arw)}, PhotoBridge's own copy, was changed outside PhotoBridge, most likely by opening it in Camera Raw, which writes into the picture file. Nothing was changed. Tell Ted: Claude Code needs to look at this. To adjust a picture himself, he should use adjust_in_camera_raw.`);
    if (now === null) { writeFileSync(this.s.xmp, this.xml); notes.push('The sidecar was missing; PhotoBridge rewrote its current revision.'); }
    else if (now !== this.s.lastSidecarSha) {
      const xml = readFileSync(this.s.xmp, 'utf-8');
      this.addRevision('changed outside PhotoBridge (Camera Raw)', xml, false);
      notes.push('The sidecar was changed outside PhotoBridge (most likely by Ted in Camera Raw). PhotoBridge adopted it as a new revision; it is counted as a manual operation.');
      record('manual.jsonl', { session: this.s.name, kind: 'mechanical', description: 'sidecar changed in Camera Raw (detected)', detected: true });
    }
    const m = masksIn(this.xml);
    const acr = this.s.arw.replace(/\.[^./]+$/, '.acr');
    if (m.ai > 0) {
      if (!existsSync(acr) || statSync(acr).size === 0) notes.push(`WARNING: the sidecar has ${m.ai} AI mask(s) but the .acr file holding their pixels is missing or empty. Camera Raw silently ignores such masks.`);
      else { const a = sha(acr); if (this.s.acrSha && a !== this.s.acrSha) notes.push('The .acr file (AI mask pixels) changed since PhotoBridge last saw it.'); this.s.acrSha = a; }
    }
    this.save();
    return notes;
  }
  addRevision(label: string, xml: string, write = true) {
    if (write && getTop(xml, 'crs:ProcessVersion') === null) {
      if (this.s.raw !== false) xml = keepAdobeColor(xml); // a slide keeps the look it opened with (photos have none)
      xml = setTop(xml, 'crs:ProcessVersion', PROCESS_VERSION); // the sidecar's own, not the copy inside the look
    }
    this.s.revisions = this.s.revisions.slice(0, this.s.rev + 1);
    this.s.revisions.push({ n: this.s.revisions.length, label, xml, at: new Date().toISOString() });
    this.s.rev = this.s.revisions.length - 1; this.s.render = null; // revision numbers are reused after an undo
    if (write) writeFileSync(this.s.xmp, xml);
    this.s.lastSidecarSha = sha(this.s.xmp);
    this.save();
  }
  requireRaw() { if (this.s.phase !== 'raw') throw new Problem('The session is in the Photoshop phase: RAW settings and geometry are fixed. To change them, call return_to_raw (it keeps the Photoshop file but its edits will not carry over).'); }
  requirePs() { if (this.s.phase !== 'photoshop' || !this.s.ps) throw new Problem('This works on the Photoshop working document. Call start_photoshop_editing first.'); }

  setSliders(values: Record<string, number>): string[] {
    this.requireRaw();
    const notes = this.checkSidecar();
    let x = this.xml; const changed: string[] = [];
    for (const [name, v] of Object.entries(values)) {
      const sl = this.slider(name);
      if (!(v >= sl.min && v <= sl.max)) throw new Problem(`${name} must be between ${sl.min} and ${sl.max}.`);
      x = setA(x, `crs:${sl.key}`, fmt(sl, v)); changed.push(`${name} ${fmt(sl, v)}`);
    }
    if (this.s.raw === false && ('warmth' in values || 'tint' in values)) {
      x = setA(x, 'crs:WhiteBalance', 'Custom');
      for (const k of ['IncrementalTemperature', 'IncrementalTint']) if (getA(x, `crs:${k}`) === null) x = setA(x, `crs:${k}`, '0');
    } else if ('temperature' in values || 'tint' in values) {
      x = setA(x, 'crs:WhiteBalance', 'Custom');
      if (!('temperature' in values) && getA(x, 'crs:Temperature') === null) x = setA(x, 'crs:Temperature', this.s.effective.Temperature ?? '5000');
      if (!('tint' in values) && getA(x, 'crs:Tint') === null) x = setA(x, 'crs:Tint', this.s.effective.Tint ?? '0');
    }
    this.addRevision(changed.join(', '), x);
    return notes;
  }
  resetAdjustments(): string[] {
    this.requireRaw();
    const notes = this.checkSidecar();
    let x = this.xml;
    for (const sl of Object.values(SLIDERS)) x = delA(x, `crs:${sl.key}`);
    x = setLens(delA(x, 'crs:IncrementalTint'), false);
    x = delA(x, 'crs:WhiteBalance');
    if (masksIn(x).ai + masksIn(x).other > 0) notes.push('Masks in the sidecar were kept (reset affects the global sliders only).');
    this.addRevision('reset adjustments', x);
    return notes;
  }
  /** NEF photos: Camera Raw's lens profile on or off. Taken back, with the reason, if Camera Raw has no profile for the lens. */
  async setLensCorrection(on: boolean): Promise<string[]> {
    this.requireRaw();
    if (this.s.kind !== 'photo' || this.s.raw === false) throw new Problem('Lens correction is for NEF photos only: a slide is a scan, and a HEIC, JPEG or TIFF is already a finished picture. Nothing was changed.');
    const notes = this.checkSidecar();
    this.addRevision(`lens correction ${on ? 'on' : 'off'}`, setLens(this.xml, on));
    if (!on) return notes;
    await this.ensureRender();
    const name = this.s.effective.LensProfileName;
    if (!name) { this.rawUndo(); throw new Problem(`Camera Raw has no profile for this lens${nikonTags(this.s.arw).lens ? ` (${nikonTags(this.s.arw).lens})` : ''}, so lens correction was not applied. Nothing was changed.`); }
    return [...notes, `Lens profile: ${name}.`];
  }
  setGeometry(g: Parameters<typeof changeGeometry>[1]): string[] {
    this.requireRaw();
    const notes = this.checkSidecar();
    let r; try { r = changeGeometry(readCrop(this.xml, this.orientation0), g); } catch (e) { throw new Problem((e as Error).message); }
    const parts = [g.rotate && `rotate ${g.rotate}`, g.straighten && `straighten ${g.straighten}°`, g.insets && `crop ${JSON.stringify(g.insets)}`].filter(Boolean);
    this.addRevision(parts.join(', '), writeCrop(this.xml, r.crop));
    const d = displayedSize(r.crop);
    return [...notes, ...r.notes, `Expected size about ${Math.round(d.width)} × ${Math.round(d.height)} px.`];
  }
  /** Opens Camera Raw's window on a throwaway copy with the current settings, for Ted to adjust. */
  async openForTed(): Promise<string[]> {
    this.requireRaw();
    if (this.s.hand) throw new Problem('Camera Raw is already open for Ted. When he says he is finished, call this with step "finished".');
    const notes = this.checkSidecar(); await this.ensureRender();
    let n = 1; while (existsSync(this.p('hand', String(n)))) n++;
    const file = throwaway(this.s.arw, this.p('hand', String(n))), xmp = file.replace(/\.[^./]+$/, '.xmp');
    let x = writeCrop(this.xml, readCrop(this.xml, this.orientation0));
    if (getTop(x, 'crs:ProcessVersion') === null) x = setTop(this.s.raw === false ? x : keepAdobeColor(x), 'crs:ProcessVersion', PROCESS_VERSION);
    const marked = this.s.raw === false && !Number(getA(x, 'crs:Exposure2012') ?? 0); if (marked) x = setA(x, 'crs:Exposure2012', WINDOW_MARK);
    writeFileSync(xmp, x); copyAcr(this.s.arw, file);
    this.s.hand = { file, xmp, fileSha: sha(file), xmpSha: sha(xmp), at: new Date().toISOString(), marked }; this.save();
    try {
      await asIs(async () => {
        await camera.open(file);
        // The window is open once Photoshop stops answering. If it answers with the picture open, there was no window.
        for (let silent = 0, end = Date.now() + 60000; silent < 2;) {
          if (Date.now() > end) throw new Problem('Camera Raw did not open the picture within a minute. Nothing was changed. If its window appears later, Ted can click Cancel in it.');
          try {
            if (await this.g.read<boolean>(`for (var i = app.documents.length - 1; i >= 0; i--) if (docPath(app.documents[i]) === ${q(file)}) { app.documents[i].close(SaveOptions.DONOTSAVECHANGES); return J(true); } return J(false);`, 3)) throw new Problem('Photoshop opened the picture without Camera Raw\'s window. Nothing was changed. Tell Ted: Claude Code needs to look at this.');
            silent = 0; await new Promise((z) => setTimeout(z, 400));
          } catch (e) { if (!(e instanceof Busy)) throw e; silent++; }
        }
        await camera.front();
      });
    } catch (e) { this.dropHand(); throw e; }
    record('manual.jsonl', { session: this.s.name, kind: 'creative', description: 'Camera Raw opened for Ted to adjust', detected: false });
    return notes;
  }
  /** keep: after an unexplained failure the throwaway copy stays, because Ted's change may be in it. */
  private dropHand(keep = false) { const h = this.s.hand; this.s.hand = null; this.save(); if (h && !keep) rmSync(h.file, { force: true }); }
  /** Ted has closed Camera Raw's window: takes over what he saved there, or finds that he changed nothing. */
  async finishForTed(): Promise<{ changed: boolean; text: string }> {
    const h = this.s.hand; if (!h) throw new Problem('Camera Raw is not open for Ted. Call this with step "open" first.');
    try {
      await asIs(() => this.g.read(`for (var i = app.documents.length - 1; i >= 0; i--) if (docPath(app.documents[i]) === ${q(h.file)}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 8)); // he clicked Open instead of Done
    } catch (e) { if (e instanceof Busy) throw new Busy('Camera Raw\'s window is still open. Ask Ted to click Done in it (or Cancel, to keep the picture as it was), then call this again with step "finished". Nothing was changed.'); throw e; }
    // The Delete key marks the picture for the Trash in Camera Raw, and Done then moves it there: only this copy.
    if (!existsSync(h.file)) { this.dropHand(); throw new Problem('In Camera Raw the picture was marked for deletion (the Delete key does that, with a small trash can on the picture), so Done threw away the copy he was working on, and his changes with it. Nothing else is affected: the session is as it was before he opened Camera Raw, and the original was never involved. Offer to open Camera Raw again (step "open").'); }
    const heic = this.s.raw === false, now = () => `${existsSync(h.xmp) ? sha(h.xmp) : '-'} ${sha(h.file)}`, was = `${h.xmpSha} ${h.fileSha}`;
    let seen = now(); for (let i = 0, same = 0; i < 20 && same < (seen === was ? 4 : 2); i++) { await new Promise((z) => setTimeout(z, 500)); const x = now(); same = x === seen ? same + 1 : 0; seen = x; } // Camera Raw may still be writing
    if (seen === was) { this.dropHand(); return { changed: false, text: 'Ted changed nothing in Camera Raw (he clicked Cancel, or closed the window): the settings are as before. If he did mean to change something, open it again.' }; }
    const where = savedWhere({ file: h.fileSha, xmp: h.xmpSha }, { file: sha(h.file), xmp: existsSync(h.xmp) ? sha(h.xmp) : null });
    if (!heic && sha(h.file) !== h.fileSha) { this.dropHand(true); throw new Problem('Camera Raw changed the RAW copy itself, which has never happened before, so his change was not taken over. The session\'s own files are untouched. Tell Ted: Claude Code needs to look at this.'); }
    const before = this.xml, eff = { ...this.s.effective }, c0 = readCrop(before, this.orientation0);
    let xml: string; try { if (where === 'nowhere') throw new Error('Camera Raw deleted its settings file and saved nothing in the picture'); xml = savedSettings(h.file, h.xmp, where, c0.orientation); if (h.marked && getA(xml, 'crs:Exposure2012') === WINDOW_MARK) xml = setA(xml, 'crs:Exposure2012', '0.00'); } catch (e) { this.dropHand(true); throw new Problem(`${(e as Error).message}, so Ted's change could not be taken over. The picture is as it was before he opened Camera Raw. Tell Ted: Claude Code needs to look at this.`); }
    if (masksIn(xml).ai > 0 && existsSync(acrOf(h.file))) { copyAcr(h.file, this.s.arw); this.s.acrSha = sha(acrOf(this.s.arw)); }
    this.checkSidecar(); this.addRevision('adjusted by Ted in Camera Raw', xml);
    try { await this.ensureRender(); } catch (e) { this.rawUndo(); if (!(e instanceof Problem)) throw e; /* busy: "finished" can be tried again */ this.dropHand(); throw new Problem(`Ted's change could not be used, and the picture is back as it was before he opened Camera Raw. ${e.message}`); }
    this.dropHand();
    const c1 = readCrop(xml, this.orientation0), d0 = displayedSize(c0), d1 = displayedSize(c1), turn = (c: typeof c0) => -c.angle * ([2, 4, 5, 7].includes(c.orientation) ? -1 : 1), deg = (v: number) => Math.abs(v) < 0.005 ? 'not turned' : `${Math.abs(v).toFixed(2)}° ${v > 0 ? 'clockwise' : 'counter-clockwise'}`;
    const out = [Math.abs(turn(c0) - turn(c1)) >= 0.005 ? `Angle: was ${deg(turn(c0))}, now ${deg(turn(c1))}.` : `Angle: unchanged (${deg(turn(c1))}).`, `Size: ${Math.round(d0.width)} × ${Math.round(d0.height)}, now ${Math.round(d1.width)} × ${Math.round(d1.height)} px.`];
    if (c0.orientation !== c1.orientation) out.push('He also turned the picture by a quarter or half turn, or mirrored it.');
    const sliders = Object.keys(SLIDERS).filter((k) => k !== (heic ? 'temperature' : 'warmth')).flatMap((k) => { const key = `crs:${this.slider(k).key}`, a = getA(before, key) ?? eff[this.slider(k).key] ?? null, b = getA(xml, key) ?? this.s.effective[this.slider(k).key] ?? null; return a !== null && b !== null && Math.abs(Number(a) - Number(b)) > 1e-6 ? [`${k} ${a} → ${b}`] : []; });
    if (sliders.length) out.push(`Settings he changed: ${sliders.join(', ')}.`);
    const l0 = profileOf(before), l1 = profileOf(xml); if (l0 !== l1 && l1) out.push(`Profile: ${l0 ?? 'the default'}, now ${l1}.`);
    const m0 = masksIn(before), m1 = masksIn(xml); if (m0.ai !== m1.ai || m0.other !== m1.other) out.push('He changed masks in Camera Raw; they are kept.');
    return { changed: true, text: `TED'S CHANGE IS IN. ${out.join(' ')} Keep it: do not change what he set unless he asks. undo takes his change back as one step.` };
  }
  rawUndo(): string {
    this.requireRaw(); this.checkSidecar();
    if (this.s.rev === 0) throw new Problem('Nothing to undo: this is the starting revision.');
    const undone = this.s.revisions[this.s.rev]!.label;
    this.s.rev -= 1; this.s.render = null; writeFileSync(this.s.xmp, this.xml); this.s.lastSidecarSha = sha(this.s.xmp); this.save();
    return undone;
  }
  /** The settings in effect: the sidecar's values, then the rendered document's (Camera Raw's defaults). */
  settings() {
    const out: Record<string, string> = {};
    for (const name of Object.keys(SLIDERS)) {
      const photo = this.s.raw === false;
      if ((photo && name === 'temperature') || (!photo && name === 'warmth')) continue; // only the white-balance control this file type has
      const sl = this.slider(name);
      out[name] = getA(this.xml, `crs:${sl.key}`) ?? (this.s.effective[sl.key] ? `${this.s.effective[sl.key]} (default)` : 'default');
    }
    out.white_balance = getA(this.xml, 'crs:WhiteBalance') ?? 'As Shot';
    if (this.s.kind === 'photo' && this.s.raw) out.lens_correction = getA(this.xml, 'crs:LensProfileEnable') === '1' ? `on (${this.s.effective.LensProfileName ?? 'not yet rendered'})` : 'off';
    const c = readCrop(this.xml, this.orientation0), d = displayedSize(c);
    out.process_version = `${getTop(this.xml, 'crs:ProcessVersion') ?? 'not set'} (last render: ${this.s.effective.ProcessVersion ?? 'not yet rendered'})`;
    return { settings: out, geometry: { orientation: c.orientation, straighten_angle: Number(c.angle.toFixed(3)), size: `${Math.round(d.width)} × ${Math.round(d.height)}` }, masks: masksIn(this.xml) };
  }

  // ---- Rendering and previews ----
  /** The RAW phase's rendered document for the current revision, opened headless, the previous one closed. */
  async ensureRender(): Promise<{ docId: number; ms: number }> {
    if (this.s.render && this.s.render.rev === this.s.rev) {
      const p = await this.g.probe(this.s.render.docId, 10).catch(() => null);
      if (p?.doc) return { docId: this.s.render.docId, ms: 0 };
    }
    const t = performance.now();
    const keys = [...Object.values(SLIDERS).map((s) => s.key), 'IncrementalTint', 'WhiteBalance', 'LensProfileEnable', 'LensProfileName', 'ProcessVersion'];
    const r = await this.g.open<{ id: number; xmp: string; w: number; h: number }>('render', `app.displayDialogs = DialogModes.NO;
      var old = [], i; for (i = 0; i < app.documents.length; i++) if (docPath(app.documents[i]) === ${q(this.s.arw)}) old.push(app.documents[i].id);
      live(); var d = ${this.openJs(this.s.arw)}; if (docPath(d) !== ${q(this.s.arw)}) throw new Error('the picture did not open');
      for (i = 0; i < old.length; i++) { if (old[i] === d.id) throw new Error('Photoshop did not render the picture again'); docById(old[i]).close(SaveOptions.DONOTSAVECHANGES); } makeActive(d); // the new one first: Photoshop is never left empty
      return J({id: d.id, xmp: d.xmpMetadata.rawData, w: d.width.as('px'), h: d.height.as('px')});`, 60);
    const eff: Record<string, string | null> = {};
    for (const k of keys) eff[k] = effectiveValue(r.xmp, `crs:${k}`);
    // Camera Raw ignores a sidecar silently (it does for JPEGs), so check that the settings and the crop took effect.
    const off = keys.filter((k) => { const want = getA(this.xml, `crs:${k}`); return want !== null && k !== 'ProcessVersion' && (Number.isNaN(Number(want)) ? eff[k] !== want : eff[k] === null || Math.abs(Number(eff[k]) - Number(want)) > 1e-6); });
    if (this.s.frameUnconfirmed && getA(this.xml, 'crs:HasCrop') !== 'True') { // a NEF's own size tags can be a few pixels off what Camera Raw makes of it
      const o = readCrop(this.xml, this.orientation0).orientation, f = o >= 5 ? { width: r.h, height: r.w } : { width: r.w, height: r.h };
      const near = (was: { width: number; height: number }) => Math.abs(f.width - was.width) <= 64 && Math.abs(f.height - was.height) <= 64;
      // Not the size noted when the session was started? It may have been read wrongly then, so read the file again. The render must agree with that.
      if (near(this.s.frame!) || (/\.nef$/i.test(this.s.arw) && near((await nefShape(this.s.arw)).frame))) {
        if (!near(this.s.frame!)) record('fixes.jsonl', { session: this.s.name, fix: 'size read again from the NEF', was: this.s.frame, now: f });
        this.s.frame = f; this.s.frameUnconfirmed = false; setFrame(f, this.s.hiddenTurns); this.save(); }
    }
    const size = displayedSize(readCrop(this.xml, this.orientation0));
    if (off.length || Math.abs(size.width - r.w) > 3 || Math.abs(size.height - r.h) > 3) throw new Problem(`Camera Raw did not apply PhotoBridge's settings to this picture (${off.length ? `${off.join(', ')} not in effect` : `it rendered ${r.w} × ${r.h} px, expected about ${Math.round(size.width)} × ${Math.round(size.height)}`}). Stop and tell Ted: Claude Code needs to look at this.`);
    this.s.effective = eff; this.s.render = { docId: r.id, rev: this.s.rev }; this.save();
    if (eff.ProcessVersion !== PROCESS_VERSION) throw new Problem(`Camera Raw rendered with process version ${eff.ProcessVersion}, not ${PROCESS_VERSION}: tone settings would not apply as intended. Nothing more was done; tell Claude Code.`);
    return { docId: r.id, ms: Math.round(performance.now() - t) };
  }
  /** Ted compares by clicking layers' eye icons, which Photoshop records as "Layer Visibility" steps (changes made by script are not
   *  recorded). If nothing else happened since PhotoBridge's last step and every layer is visible again, go back to that step: the
   *  picture is the same, undo keeps working, and it is not a manual edit. Anything else is left alone for the usual checks. */
  async settleVisibility(): Promise<void> {
    const ps = this.s.ps; if (!ps || this.g.outstanding) return;
    const p = await this.g.probe(ps.docId, 20).catch(() => null), d = p?.doc;
    if (!d || d.path !== ps.path || d.hidden.length) return;
    const at = ps.index !== undefined && d.history[ps.index] === ps.state ? ps.index : d.history.lastIndexOf(ps.state);
    if (at < 0 || d.stateIndex <= at) return;
    const since = d.history.slice(at + 1);
    if (!since.every((n) => n === 'Layer Visibility')) return;
    const r = await this.g.act<{ ok: boolean; index: number; hidden: number }>('settle layer visibility', `var d = docById(${ps.docId}); if (!d || docPath(d) !== ${q(ps.path)}) return J({ok:false});
      app.activeDocument = d; var hs = d.historyStates; if (hs.length !== ${d.history.length} || hs[${at}].name !== ${q(ps.state)} || d.activeHistoryState.name !== 'Layer Visibility') return J({ok:false});
      live(); d.activeHistoryState = hs[${at}]; var s = docState(d); return J({ok: true, index: s.stateIndex, hidden: s.hidden.length});`, 20);
    if (!r.ok) return;
    if (r.index !== at || r.hidden) throw new Problem('Photoshop did not return cleanly to PhotoBridge\'s last step after the layer comparison. Nothing was changed; ask Ted to click the last PhotoBridge step ("PB …") in the History panel.');
    ps.index = at; this.save();
    record('fixes.jsonl', { session: this.s.name, event: 'layer visibility steps ignored', steps: since.length });
  }
  /** The document previews come from: the current render (RAW phase) or the working PSD. */
  async currentDoc(): Promise<{ docId: number; renderMs: number }> {
    if (this.s.phase === 'photoshop') {
      await this.openParked();
      await this.settleVisibility();
      const p = await this.g.probe(this.s.ps!.docId, 20);
      if (!p.doc) throw new Problem('The Photoshop working document is not open. Ask Ted whether it was closed.');
      const back = steppedBack(p.doc, this.s.ps!.index);
      if (back) throw new Problem(back);
      if (p.doc.hidden.length) throw new Problem(`These layers are hidden in Photoshop: ${p.doc.hidden.join(', ')}. Previews and exports would leave them out. Ted may be comparing by hiding layers: ask him to turn them back on (or to tell you he hid them on purpose), then try again. Nothing was changed.`);
      if (moved(p.doc, this.s.ps!)) throw new Problem(`The document has changes made outside PhotoBridge (its current step is "${p.doc.state}", PhotoBridge's last is "${this.s.ps!.state}"). Ask Ted what he did, then call adopt_outside_changes before previewing. Nothing was changed.`);
      return { docId: this.s.ps!.docId, renderMs: 0 };
    }
    const r = await this.ensureRender(); return { docId: r.docId, renderMs: r.ms };
  }
  async dims(docId: number) { const p = await this.g.probe(docId, 10); return { W: p.doc!.width, H: p.doc!.height }; }
  async exportFrom(docId: number, e: Exp[]): Promise<Array<{ w: number; h: number }>> {
    return this.g.act(`export`, `${EXPORT} var d = docById(${docId}); if (!d) throw new Error('document gone'); var ex = ${JSON.stringify(e)}; var dims = []; for (var i=0;i<ex.length;i++){ live(); dims.push(exportOne(d, ex[i])); } return J(dims);`, 90);
  }
  nextPreview(tag: string) { this.s.counters.previews++; this.save(); mkdirSync(this.p('previews'), { recursive: true }); return this.p('previews', `${String(this.s.counters.previews).padStart(3, '0')}-${tag}.jpg`); }
  /** Percent region of the current image to pixels, clipped (never shifted). */
  toPx(W: number, H: number, r: { x: number; y: number; w: number; h: number }): [number, number, number, number] {
    const x0 = Math.max(0, Math.round((r.x / 100) * W)), y0 = Math.max(0, Math.round((r.y / 100) * H));
    const x1 = Math.min(W, Math.round(((r.x + r.w) / 100) * W)), y1 = Math.min(H, Math.round(((r.y + r.h) / 100) * H));
    if (x1 - x0 < 16 || y1 - y0 < 16) throw new Problem('That region is too small or outside the image.');
    return [x0, y0, x1 - x0, y1 - y0];
  }
  /** Reads a JPEG we wrote, re-encoding smaller if it would exceed the per-image limit. */
  async payload(file: string): Promise<{ data: string; bytes: number; w: number; h: number }> {
    let buf = readFileSync(file); const m = await sharp(buf).metadata();
    for (let qy = 85; buf.length * 4 / 3 > MAX_IMAGE && qy >= 50; qy -= 10) buf = await sharp(readFileSync(file)).jpeg({ quality: qy, chromaSubsampling: '4:4:4' }).toBuffer();
    if (buf.length * 4 / 3 > MAX_IMAGE) buf = await sharp(readFileSync(file)).resize({ width: Math.round(m.width! * 0.7) }).jpeg({ quality: 80 }).toBuffer();
    return { data: buf.toString('base64'), bytes: buf.length, w: m.width!, h: m.height! };
  }

  private get startCrop() { return readCrop(this.s.slideScanXml, this.orientation0); }
  /** How the framing differs from the start (crop, straightening, rotation), or null. */
  framingChange() { return framing(this.startCrop, readCrop(this.xml, this.orientation0)); }
  /** A full-resolution 8-bit sRGB TIFF of the starting point (SlideScan's settings, or as shot), with the current geometry or the starting one. */
  async startTiff(geometry: 'current' | 'start' = 'current'): Promise<string> {
    const c = geometry === 'start' ? this.startCrop : readCrop(this.xml, this.orientation0), key = createHash('sha1').update(JSON.stringify(c)).digest('hex').slice(0, 10);
    const out = this.p('before', `start-${key}.tif`);
    if (existsSync(out)) return out;
    const arw = this.p('before', path.basename(this.s.arw));
    if (!existsSync(arw)) copyFileSync(this.s.arw, arw);
    writeFileSync(arw.replace(/\.[^./]+$/, '.xmp'), writeCrop(this.s.slideScanXml, c));
    await this.g.act('render start', `${EXPORT} app.displayDialogs = DialogModes.NO; live(); var d = ${this.openJs(arw)};
      exportOne(d, {path: ${q(out)}, format: 'tif8'}); d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 90);
    return out;
  }

  // ---- Photoshop transition ----
  async startPhotoshop(): Promise<{ psd: string; notes: string[] }> {
    this.requireRaw();
    const notes = this.checkSidecar();
    const { docId } = await this.ensureRender();
    let psd = this.p('work', `${this.s.stem}-PhotoBridge.psd`);
    for (let i = 2; existsSync(psd); i++) psd = this.p('work', `${this.s.stem}-PhotoBridge-${i}.psd`);
    const r = await this.g.act<{ id: number; state: string; index: number; path: string }>('save working PSD', `var d = docById(${docId}); if (!d) throw new Error('render gone');
      var o = new PhotoshopSaveOptions(); o.layers = true; o.alphaChannels = true; live(); d.saveAs(File(${q(psd)}), o, false);
      return J({id: d.id, state: d.activeHistoryState.name, index: d.historyStates.length - 1, path: docPath(d)});`, 90);
    if (r.path !== psd) throw new Problem(`The working PSD was saved but Photoshop reports a different path (${r.path}).`);
    writeFileSync(this.p('work', `${this.s.stem}.at-photoshop-start.xmp`), this.xml);
    this.s.phase = 'photoshop'; this.s.render = null;
    this.s.ps = { docId: r.id, path: psd, state: r.state, index: r.index, fromRev: this.s.rev, startState: r.state };
    this.save();
    await this.exportFrom(r.id, [{ path: this.p('before', 'photoshop-start.tif'), format: 'tif8' }]);
    return { psd, notes };
  }
  async returnToRaw(confirm: boolean): Promise<string> {
    this.requirePs(); this.noOpenRemoval();
    // Not opened since it was put away: what it holds is known, so it need not be opened only to be closed again.
    const kept = this.s.ps!.parked && this.s.pending?.kept && !(await this.openInPhotoshop()) && this.psdAsSaved() ? this.s.pending.kept : null;
    if (!kept) { await this.openParked(); await this.settleVisibility(); }
    const p: { doc: Pick<DocState, 'layers' | 'channels'> & Partial<DocState> | null } = kept ? { doc: null } : await this.g.probe(this.s.ps!.docId, 20);
    const extra = kept ? kept.layers.filter((l) => l !== 'Background') : p.doc ? p.doc.layers.filter((l) => l !== 'Background') : [];
    const masks = kept ? kept.channels : p.doc ? p.doc.channels : [];
    const what = `Photoshop work that would NOT carry over to a new RAW render: layers [${extra.join(', ') || 'none'}], masks [${masks.join(', ') || 'none'}]. The PSD file is kept (${path.basename(this.s.ps!.path)}).`;
    if (!confirm) return `${what} Call again with confirm_discard true to return to RAW editing.`;
    if (p.doc) {
      if (moved(p.doc as DocState, this.s.ps!)) throw new Problem('The working document has changes made outside PhotoBridge. Adopt or resolve them first.');
      await this.g.act('save and close PSD', `var d = docById(${this.s.ps!.docId}); if (docPath(d) !== ${q(this.s.ps!.path)}) throw new Error('identity'); live(); d.save(); d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 120);
    }
    this.s.archivedPsds.push(this.s.ps!.path); this.s.removal = null; this.s.removals = []; this.s.ps = null; this.s.phase = 'raw'; this.save();
    return `Back in the RAW phase. ${what}`;
  }

  // ---- Guarded Photoshop edits ----
  async psEdit<T = any>(label: string, body: string, timeoutSec = 60, verify?: (s: DocState, r: T) => string | null, removal = false) {
    this.requirePs(); if (!removal) this.noOpenRemoval();
    await this.settleVisibility();
    const ps = this.s.ps!;
    try {
      const r = await this.g.edit<T>({ docId: ps.docId, docPath: ps.path, expectedState: ps.state, expectedIndex: ps.index, label, body: `${AM} ${body}`, timeoutSec, verify });
      ps.state = r.step; ps.index = r.state.stateIndex; this.save();
      return r;
    } catch (e) {
      // A late-applied edit moves the document on; record its state so the session stays consistent.
      if (e instanceof Refused && /APPLIED \(late\)/.test(e.message)) { const p = await this.g.probe(ps.docId, 20).catch(() => null); if (p?.doc) { ps.state = p.doc.state; ps.index = p.doc.stateIndex; this.save(); } }
      throw e;
    }
  }
  async adoptOutside(): Promise<string> {
    this.requirePs();
    await this.settleVisibility();
    const p = await this.g.probe(this.s.ps!.docId, 20);
    if (!p.doc) throw new Problem('The working document is not open.');
    const back = steppedBack(p.doc, this.s.ps!.index);
    if (back) throw new Problem(`${back} Adopting this step would let the next edit discard the later steps, so PhotoBridge will not adopt it.`);
    if (!moved(p.doc, this.s.ps!)) return 'No outside changes: the document is where PhotoBridge left it.';
    const ix = this.s.ps!.index, i = ix !== undefined && p.doc.history[ix] === this.s.ps!.state ? ix : p.doc.history.lastIndexOf(this.s.ps!.state);
    const steps = i >= 0 ? p.doc.history.slice(i + 1) : p.doc.history;
    const desc = i >= 0 ? `steps after PhotoBridge's last: ${steps.join(', ')}` : `PhotoBridge's last step is no longer in the history (${p.doc.state} is current)`;
    record('manual.jsonl', { session: this.s.name, kind: 'unclassified', description: `Photoshop changes outside PhotoBridge: ${desc}`, detected: true });
    this.s.ps!.state = p.doc.state; this.s.ps!.index = p.doc.stateIndex; this.save();
    return `Adopted the current Photoshop state (${desc}). Layers now: ${p.doc.layers.join(', ')}.`;
  }
  async psUndo(): Promise<string> {
    this.requirePs(); this.noOpenRemoval();
    await this.settleVisibility();
    const ps = this.s.ps!;
    const kept = this.s.removals?.at(-1);
    if (kept && kept.endState === ps.state) { await this.revertRemoval(kept.base); this.s.removals!.pop(); this.save(); record('generative.jsonl', { session: this.s.name, event: 'undone after keeping', name: kept.name }); return `Undid the removal "${kept.name}". The document is back at "${kept.base.state}".`; }
    if (!ps.state.startsWith('PB ')) throw new Problem(`The last step ("${ps.state}") is not a PhotoBridge edit, so PhotoBridge will not undo it.`);
    const r = await this.g.act<any>('undo', `var d = docById(${ps.docId}); if (!d) return J({status:'refused', reason:'not open'});
      if (docPath(d) !== ${q(ps.path)}) return J({status:'refused', reason:'identity'}); app.activeDocument = d;
      if (d.activeHistoryState.name !== ${q(ps.state)}) return J({status:'refused', reason:'state'});
      var hs = d.historyStates, k = -1; for (var i=0;i<hs.length;i++) if (hs[i].name === d.activeHistoryState.name) k = i;
      if (k < 1) return J({status:'refused', reason:'no earlier step'}); live(); d.activeHistoryState = hs[k-1]; return J({status:'applied', state: d.activeHistoryState.name, index: k-1});`, 30);
    if (r.status !== 'applied') throw new Problem(`Undo refused (${r.reason}). Nothing was changed.`);
    const undone = ps.state; ps.state = r.state; ps.index = r.index; this.save();
    return `Undid "${undone.replace(/^PB \S+ /, '')}". The document is back at "${r.state}".`;
  }

  // ---- Masks and local adjustments (Photoshop phase) ----
  /** A mask from ellipses ChatGPT places on the faces (percent of the image: centre x, y and width, height), optionally limited to skin tones. Stored as a named channel. */
  async makeMask(name: string, ell: Ellipse[], o: { skinOnly: boolean; featherPx: number; fuzziness: number }) {
    const r = await this.psEdit<any>(`mask ${name}`, `var W = d.width.as('px'), H = d.height.as('px'); d.selection.deselect();
      var tmp = null; if (${o.skinOnly}) { skinTones(${o.fuzziness}); tmp = d.channels.add(); tmp.name = 'PB tmp'; d.selection.store(tmp); d.selection.deselect(); }
      ellipses(d, ${JSON.stringify(ell)}, W, H); if (${o.featherPx} > 0) d.selection.feather(UnitValue(${o.featherPx}, 'px'));
      if (tmp) { d.selection.load(tmp, SelectionType.INTERSECT); tmp.remove(); }
      R.bounds = selBounds(d); R.coverage = storeAs(d, ${q(name)});`, 120, (st) => (st.channels.includes(name) ? null : 'the mask channel was not created'));
    return r.result as { bounds: number[] | null; coverage: number };
  }
  /** Mask names in the working document (Photoshop channels other than the colour ones). */
  async maskNames(): Promise<string[]> { this.requirePs(); return (await this.g.probe(this.s.ps!.docId, 20)).doc?.channels ?? []; }
  private async maskEdit(label: string, names: string[], body: string, timeoutSec = 120): Promise<MaskInfo[]> {
    for (const n of names) if (/^(red|green|blue|rgb|PB tmp.*)$/i.test(n)) throw new Problem(`"${n}" can't be used as a mask name.`);
    await this.currentDoc(); // never select from an image with hidden layers or unacknowledged changes
    const r = await this.psEdit<{ masks: MaskInfo[] }>(label, `var W = d.width.as('px'), H = d.height.as('px'); d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]]; R.masks = []; ${body} d.selection.deselect();`, timeoutSec,
      (st) => { const miss = names.filter((n) => !st.channels.includes(n)); return miss.length ? `mask not created: ${miss.join(', ')}` : null; });
    return r.result.masks;
  }
  /** Photoshop's Select Subject or Select Sky as a named mask. Background is everything but the subject. */
  selectArea(name: string, area: 'subject' | 'background' | 'sky', o: { growPx: number; featherPx: number }) {
    return this.maskEdit(`select ${area}`, [name], `${area === 'sky' ? "autoSelect('selectSky', 'sky');" : `requireDevice(); autoSelect('autoCutout', 'subject');
      var tb = selBounds(d); if (tb) { var tst = storeAs(d, 'PB tmp'); var tc = chanByName(d, 'PB tmp'); if (tst > 98) { tc.remove(); throw new Error('Photoshop found no distinct subject (it selected the whole image)'); } d.selection.load(tc); tc.remove(); }
      ${area === 'background' ? 'd.selection.invert();' : ''}`}
      R.masks.push(keep(d, ${q(name)}, ${o.growPx}, ${o.featherPx}, W, H));`);
  }
  /** Photoshop's Object Selection tool, one box per person or object, each a named mask. */
  async selectObjects(items: Array<{ name: string; box: Box }>, o: { growPx: number; featherPx: number; separate: boolean }): Promise<{ masks: MaskInfo[]; notes: Overlap[] }> {
    if (new Set(items.map((i) => i.name)).size !== items.length) throw new Problem('Each object needs its own name.');
    for (const { name, box: b } of items) if (b.x >= 99.5 || b.y >= 99.5) throw new Problem(`The box for "${name}" is outside the image.`);
    const masks = await this.maskEdit(`select ${items.map((i) => i.name).join(', ')}`.slice(0, 40), items.map((i) => i.name), `var items = ${JSON.stringify(items)};
      for (var n = 0; n < items.length; n++) { d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]]; d.selection.deselect();
        try { objectSelect(items[n].box, W, H); } catch (e) { throw new Error('Photoshop could not pick out an object in the box for ' + items[n].name); }
        R.masks.push(keep(d, items[n].name, ${o.growPx}, ${o.featherPx}, W, H)); }
      var nt = separate(d, R.masks, ${o.separate}, W, H); R.masks[0].notes = nt;`, 150);
    return { masks, notes: masks.flatMap((m) => m.notes ?? []) };
  }
  async gradientMask(name: string, g: Gradient, within: string | null) {
    if (g.type === 'linear' && Math.hypot(g.from.x - g.to.x, g.from.y - g.to.y) < 1) throw new Problem('The gradient\'s two points must be at least 1% apart.');
    const { docId } = await this.currentDoc(); const { W, H } = await this.dims(docId);
    return this.importMask(`gradient ${name}`, name, (tif) => writeGradient(g, W, H, tif), within, 0);
  }
  /** A mask calculated here, brought into Photoshop as a channel, optionally limited to another mask. */
  private async importMask(label: string, name: string, write: (tif: string) => Promise<void>, within: string | null, featherPx: number): Promise<MaskInfo[]> {
    const tif = this.p('work', `mask-${Date.now()}.tif`);
    try {
      await write(tif);
      return await this.maskEdit(label, [name], `${within ? `needMask(d, ${q(within)});` : ''}
        var src = pbOpen(File(${q(tif)})); try { if (src.bitsPerChannel !== d.bitsPerChannel) src.bitsPerChannel = d.bitsPerChannel; src.channels[0].duplicate(d); } finally { src.close(SaveOptions.DONOTSAVECHANGES); app.activeDocument = d; }
        var tc = d.channels[d.channels.length - 1]; tc.name = 'PB tmp'; d.selection.load(tc); tc.remove(); ${within ? `d.selection.load(needMask(d, ${q(within)}), SelectionType.INTERSECT);` : ''}
        R.masks.push(keep(d, ${q(name)}, 0, ${featherPx}, W, H));`);
    } finally { rmSync(tif, { force: true }); }
  }
  /** The picture's own pixels (retouching included, adjustment layers left out) in the document's color values, and the named masks. */
  private async readPixels(masks: string[]): Promise<{ base: Base; masks: Map<string, Float32Array> }> {
    const { docId } = await this.currentDoc(), have = await this.maskNames(), miss = masks.filter((m) => !have.includes(m));
    if (miss.length) throw new Problem(`No mask named ${miss.map((m) => `"${m}"`).join(', ')}. Masks: ${have.join(', ') || 'none yet'}.`);
    const tag = Date.now(), tif = this.p('work', `base-${tag}.tif`), names = [...new Set(masks)], files = names.map((_, i) => this.p('work', `m-${tag}-${i}.tif`));
    try {
      const prof = await this.g.act<string>('measure', `var d = docById(${docId}); if (!d) throw new Error('document gone'); makeActive(d); live(); var dup = d.duplicate('pb_base', false);
        try { for (var i = dup.layers.length - 1; i >= 0; i--) { var l = dup.layers[i]; if (l.typename === 'ArtLayer' && l.kind !== LayerKind.NORMAL) l.remove(); }
          dup.flatten(); dropMasks(dup); var pn = dup.colorProfileName; var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.NONE; t.embedColorProfile = true; t.layers = false; t.alphaChannels = false; t.spotColor = false; dup.saveAs(File(${q(tif)}), t, true);
        } finally { dup.close(SaveOptions.DONOTSAVECHANGES); makeActive(d); } return J(pn);`, 90);
      if (names.length) await this.exportFrom(docId, names.map((n, i) => ({ path: files[i]!, format: 'tif8' as const, overlays: [{ name: n, rgb: [255, 255, 255] }], maskOnly: true })));
      const out = new Map<string, Float32Array>(); for (let i = 0; i < names.length; i++) out.set(names[i]!, await readMask(files[i]!));
      return { base: await readBase(tif, prof), masks: out };
    } finally { for (const f of [tif, ...files]) rmSync(f, { force: true }); }
  }
  /** A mask of the pixels in a brightness or color range. */
  async rangeMask(name: string, make: (W: number, H: number) => Range, within: string | null, o: { smoothPx: number; minArea: number; featherPx: number }) {
    const { base, masks } = await this.readPixels(within ? [within] : []);
    const r = await rangeMask(base, make(base.W, base.H), within ? masks.get(within)! : null, o.smoothPx, o.minArea).catch((e) => { throw new Problem(`The mask could not be made: ${(e as Error).message}. Nothing was changed.`); });
    if (!r.mask.some((v) => v > 0.25)) throw new Problem(`Nothing is in that range${within ? ` within "${within}"` : ''}. Brightness there (5, 25, 50, 75, 95% of the pixels are darker): ${r.levels.map((l) => l.toFixed(0)).join(', ')}. Nothing was changed.`);
    return { info: await this.importMask(`range ${name}`, name, (tif) => writeMask(r.mask, base.W, base.H, tif), null, o.featherPx), split: r.split, levels: r.levels, from: r.from, to: r.to };
  }
  async polygonMask(name: string, polys: Polygon[], within: string | null, featherPx: number) {
    if (polys[0]?.subtract) throw new Problem('The first polygon can\'t be a subtraction: there is nothing to take it from yet.');
    const { docId } = await this.currentDoc(); const { W, H } = await this.dims(docId); const m = await polygonMask(polys, W, H);
    return this.importMask(`polygon ${name}`, name, (tif) => writeMask(m, W, H, tif), within, featherPx);
  }
  /** Curves that bring a shaded area towards a sunlit one, as one adjustment layer directly above the pixel layers. */
  async matchArea(name: string, mask: string, ref: { region: { x: number; y: number; w: number; h: number } | null; mask: string | null }, sample: { x: number; y: number; w: number; h: number } | null, brightness: number, color: number, edge: { within: string | null; px: number }) {
    const tif = this.p('work', `match-${Date.now()}.tif`); let weights = false;
    const layer = `${name} (match)`, off = brightness === 0 && color === 0;
    let m: ReturnType<typeof matchCurves> | null = null, from: number[] = [], to: number[] = [], n = [0, 0];
    if (!off) {
      const { base, masks } = await this.readPixels([mask, ...(ref.mask ? [ref.mask] : []), ...(edge.within ? [edge.within] : [])]);
      const rect = (r: { x: number; y: number; w: number; h: number } | null) => { if (!r) return null; const [x, y, w, h] = this.toPx(base.W, base.H, r); return { x0: x, y0: y, x1: x + w, y1: y + h }; };
      const a = typical(base, [masks.get(mask)!], rect(sample)), z = typical(base, [ref.mask ? masks.get(ref.mask)! : null], rect(ref.region));
      if (a.n < 200) throw new Problem(`Only ${a.n} pixels of "${mask}" can be measured${sample ? ' in the sample region' : ''}. Nothing was changed.`);
      if (z.n < 200) throw new Problem(`Only ${z.n} pixels of the reference can be measured. Nothing was changed.`);
      if (Math.min(...z.rgb) > 0.985) throw new Problem('The reference is blown out to white, so it has no color to match. Choose a sunlit part with some tone. Nothing was changed.');
      m = matchCurves(a.rgb, z.rgb, base.profile, brightness / 100, color / 100); from = a.rgb; to = z.rgb; n = [a.n, z.n];
      if (m.gains.some((g) => g > 16 || g < 1 / 16)) throw new Problem('The two areas differ by more than 4 stops; they are probably not the same material. Nothing was changed.');
      if (edge.px > 0) { await writeMask(await evenEdge(base, masks.get(mask)!, edge.within ? masks.get(edge.within)! : null, m, a.rgb, z.rgb, edge.px), base.W, base.H, tif); weights = true; }
    }
    const r = await this.psEdit<any>(`match ${name}`, `var L = ${q(layer)}, removed = 0; for (var i = d.layers.length - 1; i >= 0; i--) if (d.layers[i].name === L) { d.layers[i].remove(); removed++; }
      if (${off}) { if (!removed) throw new Error('nothing to remove: there is no match named ' + ${q(name)}); }
      else { var M = needMask(d, ${q(mask)}); ${weights ? `var src = pbOpen(File(${q(tif)})); try { if (src.bitsPerChannel !== d.bitsPerChannel) src.bitsPerChannel = d.bitsPerChannel; src.channels[0].duplicate(d); } finally { src.close(SaveOptions.DONOTSAVECHANGES); makeActive(d); } M = d.channels[d.channels.length - 1]; M.name = 'PB tmp';` : ''}
        d.activeLayer = d.layers[0]; d.selection.deselect(); d.selection.load(M); ${weights ? 'M.remove();' : ''} makeAdj(L, 'Crvs'); setCurves3(${JSON.stringify(m?.curves ?? [])});
        var me = d.activeLayer, low = null; for (var i = 0; i < d.layers.length; i++) { var l = d.layers[i]; if (l.typename === 'ArtLayer' && l.kind === LayerKind.NORMAL) { low = l; break; } }
        if (low) me.move(low, ElementPlacement.PLACEBEFORE); }
      d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]]; R.removed = removed;`, 120, (st) => (st.layers.includes(layer) === off ? `the layer "${layer}" is ${off ? 'still there' : 'missing'}` : null)).finally(() => rmSync(tif, { force: true }));
    const pct = (v: number[]) => v.map((x) => Math.round(x * 100)), after = m ? from.map((v, k) => m!.at(k, v)) : [];
    return { layer, removed: r.result.removed as number, off, from: pct(from), to: pct(to), after: pct(after), stops: m?.stops ?? 0, n };
  }
  combineMasks(name: string, start: string, steps: Array<{ op: 'add' | 'subtract' | 'intersect'; mask: string }>, invert: boolean, featherPx: number) {
    const T = { add: 'EXTEND', subtract: 'DIMINISH', intersect: 'INTERSECT' };
    return this.maskEdit(`combine ${name}`, [name], `${[start, ...steps.map((x) => x.mask)].map((m) => `needMask(d, ${q(m)});`).join(' ')}
      d.selection.load(needMask(d, ${q(start)}), SelectionType.REPLACE);
      ${steps.map((x) => `d.selection.load(needMask(d, ${q(x.mask)}), SelectionType.${T[x.op]}); if (!selBounds(d)) throw new Error('nothing is left after ${x.op} ' + ${q(x.mask)});`).join('\n      ')}
      ${invert ? 'd.selection.invert();' : ''} R.masks.push(keep(d, ${q(name)}, 0, ${featherPx}, W, H));`);
  }
  async deleteMask(name: string) {
    await this.currentDoc();
    await this.psEdit(`delete mask ${name}`, `needMask(d, ${q(name)}).remove(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];`, 60, (st) => (st.channels.includes(name) ? 'the mask is still there' : null));
  }
  async refineMask(name: string, o: { add: Ellipse[]; subtract: Ellipse[]; expandPx: number; featherPx: number; edgeFeatherPx: number; edge?: EdgeRefine | null }) {
    const r = await this.psEdit<any>(`refine ${name}`, `var W = d.width.as('px'), H = d.height.as('px'); var ch = chanByName(d, ${q(name)}); if (!ch) throw new Error('no mask named ${name.replace(/'/g, '')}');
      var add = ${JSON.stringify(o.add)}, sub = ${JSON.stringify(o.subtract)}, tmpA = null, tmpS = null;
      if (add.length) { ellipses(d, add, W, H); if (${o.edgeFeatherPx} > 0) d.selection.feather(UnitValue(${o.edgeFeatherPx}, 'px')); tmpA = d.channels.add(); tmpA.name = 'PB tmpA'; d.selection.store(tmpA); d.selection.deselect(); }
      if (sub.length) { ellipses(d, sub, W, H); if (${o.edgeFeatherPx} > 0) d.selection.feather(UnitValue(${o.edgeFeatherPx}, 'px')); tmpS = d.channels.add(); tmpS.name = 'PB tmpS'; d.selection.store(tmpS); d.selection.deselect(); }
      d.selection.load(ch, SelectionType.REPLACE);
      if (tmpA) { d.selection.load(tmpA, SelectionType.EXTEND); tmpA.remove(); }
      if (tmpS) { d.selection.load(tmpS, SelectionType.DIMINISH); tmpS.remove(); }
      ${o.edge ? `refineEdge(${JSON.stringify(o.edge)});` : ''}
      if (${o.expandPx} > 0) d.selection.expand(UnitValue(${o.expandPx}, 'px')); if (${o.expandPx} < 0) d.selection.contract(UnitValue(${-o.expandPx}, 'px'));
      if (${o.featherPx} > 0) d.selection.feather(UnitValue(${o.featherPx}, 'px'));
      R.bounds = selBounds(d); R.coverage = storeAs(d, ${q(name)});`, 120, (st) => (st.channels.includes(name) ? null : 'the mask channel is missing'));
    return r.result as { bounds: number[] | null; coverage: number };
  }
  /**
   * A local adjustment: adjustment layers named "<name> - …" through a mask (or over the whole image), replacing any
   * previous layers of the same name, in one undoable step.
   */
  async localAdjustment(name: string, mask: string | null, a: { brightness: number; contrast: number; saturation: number; warmth: number; green_magenta: number }) {
    const k = a.brightness, c = a.contrast, cl = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    const curve = [[0, 0], [64, cl(64 + 1.3 * k - 0.6 * c)], [128, cl(128 + k)], [192, cl(192 + 0.5 * k + 0.6 * c)], [255, 255]];
    const mid = [Math.round(a.warmth / 2), Math.round(a.green_magenta), Math.round(-a.warmth)];
    const r = await this.psEdit<any>(`adjust ${name}`, `var P = ${q(`${name} - `)}; var removed = 0;
      for (var i = d.layers.length - 1; i >= 0; i--) if (d.layers[i].name.indexOf(P) === 0) { d.layers[i].remove(); removed++; }
      var M = ${mask ? `chanByName(d, ${q(mask)})` : 'null'}; ${mask ? `if (!M) throw new Error('no mask named ${mask.replace(/'/g, '')}');` : ''}
      d.activeLayer = d.layers[0];
      var made = [];
      function sel(){ d.selection.deselect(); if (M) d.selection.load(M); }
      if (${k !== 0 || c !== 0}) { sel(); makeAdj(P + 'curves', 'Crvs'); setCurve(${JSON.stringify(curve)}); made.push(P + 'curves'); }
      if (${a.saturation !== 0}) { sel(); makeAdj(P + 'saturation', 'HStr'); setHueSat(${Math.round(a.saturation)}); made.push(P + 'saturation'); }
      if (${a.warmth !== 0 || a.green_magenta !== 0}) { sel(); makeAdj(P + 'color', 'ClrB'); setColorBalance(${JSON.stringify(mid)}); made.push(P + 'color'); }
      d.selection.deselect(); d.activeChannels = [d.channels[0], d.channels[1], d.channels[2]];
      if (!made.length && !removed) throw new Error('nothing to do: all amounts are zero');
      R.made = made; R.removed = removed;`, 120);
    return r.result as { made: string[]; removed: number };
  }

  /** Noise reduction in one masked area: a noise-reduced copy of the pixels, named "<name> (noise reduction)", below the adjustment
   *  layers. The same name replaces it; both amounts 0 remove it. One undoable step. */
  async reduceNoise(name: string, mask: string, luminance: number, color: number): Promise<{ removed: number; made: boolean; ms: number }> {
    const layer = name + NOISE_SUFFIX, on = luminance > 0 || color > 0;
    const r = await this.psEdit<{ removed: number }>(`reduce noise ${name}`, `${NOISE_JS} pbNoise(d, R, ${q(layer)}, ${q(mask)}, ${Math.round(luminance)}, ${Math.round(color)});`, 150,
      (st) => (st.layers.includes(layer) !== on ? `the layer "${layer}" is ${on ? 'missing' : 'still there'}` : st.hidden.length ? `layers were left hidden: ${st.hidden.join(', ')}` : null));
    return { removed: r.result.removed, made: on, ms: r.ms };
  }

  // ---- Spot removal ----
  /** Photoshop's Remove Tool (generative AI off) on small areas, on the layer "Retouch" below every adjustment layer, as one undoable step.
   *  The whole picture is compared before and after; a change away from the spots is undone and reported. */
  async removeSpots(spots: Spot[]): Promise<{ before: string; after: string; W: number; H: number; boxes: Array<[number, number, number, number]>; made: boolean; unchanged: number[]; farthest: number }> {
    const { docId } = (this.requirePs(), await this.currentDoc()); const { W, H } = await this.dims(docId);
    spots.forEach((e, i) => { if (e.x - e.w / 2 >= 100 || e.x + e.w / 2 <= 0 || e.y - e.h / 2 >= 100 || e.y + e.h / 2 <= 0) throw new Problem(`Spot ${i + 1} is outside the image. Nothing was changed.`); });
    const area = spots.reduce((n, e) => n + (Math.PI / 4) * e.w * e.h, 0) / 100;
    if (area > MAX_REMOVAL) throw new Problem(`The spots cover ${area.toFixed(1)}% of the image; at most ${MAX_REMOVAL}% per call. This tool is for small blemishes. Nothing was changed.`);
    const strokes = spots.map((e) => spotStroke(e, W, H)), tag = `remove-${Date.now()}`;
    const before = this.p('before', 'removal-before.tif'), after = this.p('before', 'removal-after.tif'), files = strokes.map((_, i) => this.p('work', `${tag}-${i}.bin`)), X = ['before', 'after'].map((n) => this.p('before', `removal-${n}-exact.tif`)) as [string, string];
    mkdirSync(this.p('before'), { recursive: true });
    await this.exportFrom(docId, [{ path: before, format: 'tif8', exact: X[0] }]);
    let made: boolean;
    try {
      strokes.forEach((k, i) => writeFileSync(files[i]!, strokeData(k.pts)));
      const r = await this.psEdit<{ made: boolean; ms: number[]; hid: number; below: string }>(`remove ${spots.length} spot${spots.length > 1 ? 's' : ''}`, `${REMOVE_JS} pbRemove(d, R, ${JSON.stringify(strokes.map((k, i) => ({ file: files[i], brush: k.brush })))});`, 150,
        (st) => (!st.layers.includes('Retouch') ? 'the Retouch layer is missing' : st.hidden.length ? `layers were left hidden: ${st.hidden.join(', ')}` : null));
      made = r.result.made; record('remove.jsonl', { session: this.s.name, spots, ms: r.result.ms, editMs: r.ms });
    } finally { files.forEach((f) => rmSync(f, { force: true })); }
    const undo = async (why: string): Promise<never> => { // an unchecked removal is never left in place silently
      let u: string; try { u = await this.psUndo(); } catch (e) { throw new Problem(`${why} It could NOT be undone automatically (${(e as Error).message}). Ask Ted to look at the document before continuing.`); }
      throw new Problem(`${why} ${u}`); };
    let c: Awaited<ReturnType<typeof checkRemoval>>;
    try { await this.exportFrom(docId, [{ path: after, format: 'tif8', exact: X[1] }]); c = await checkRemoval(X[0], X[1], strokes); } catch (e) { return undo(`The removal was made, but it could not be checked (${(e as Error).message}).`); }
    record('remove.jsonl', { session: this.s.name, check: c });
    if (c.stray) return undo(`The removal changed ${c.stray} pixels more than 3 px outside the spots (the farthest ${c.farthest} px away; ${strayText(c.strays!)}).`);
    X.forEach((f) => rmSync(f, { force: true }));
    if (c.changed.every((n) => !n)) return undo('The removal made no visible difference at any of the spots.');
    const boxes = strokes.map((k): [number, number, number, number] => { const xs = k.pts.map((p) => p[0]), ys = k.pts.map((p) => p[1]), m = k.brush / 2; return [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]; });
    return { before, after, W, H, boxes, made, unchanged: c.changed.flatMap((n, i) => (n ? [] : [i + 1])), farthest: c.farthest };
  }

  // ---- Object removal with Generative Fill (sends picture data to Adobe, with Ted's approval each time) ----
  /** In this process: a generation under way. */
  generating: Promise<void> | null = null;
  private newCode() { const A = 'ACDEFGHJKMNPQRTUVWXY3479'; return Array.from({ length: 4 }, () => A[randomInt(A.length)]).join(''); }
  /** Other edits, saving and leaving wait until Ted has kept or discarded generated content. A mere proposal doesn't block: the next edit cancels it. */
  private noOpenRemoval() {
    const r = this.s.removal; if (!r) return;
    if (r.phase === 'proposed') return;
    throw new Problem(r.phase === 'generating' ? `Photoshop is generating the removal "${r.name}". Call remove_object with step "result" first. Nothing was changed.` : `The generated removal "${r.name}" is waiting for Ted to keep or discard it. Settle that first (remove_object, step "keep" or "discard"). Nothing was changed.`);
  }
  /** Step 1: nothing is sent. Checks the selection and issues the code Ted approves the upload with. */
  async proposeRemoval(name: string, mask: string, polygon: Array<{ x: number; y: number }> | null): Promise<Removal> {
    this.requirePs(); this.finished(); this.noOpenRemoval();
    const layer = REMOVED + name;
    if (polygon) await this.maskEdit(`mask ${mask}`, [mask], `var P = ${JSON.stringify(polygon.map((p) => [p.x, p.y]))}, Q = []; for (var i = 0; i < P.length; i++) Q.push([Math.max(0, Math.min(W, P[i][0] * W / 100)), Math.max(0, Math.min(H, P[i][1] * H / 100))]); d.selection.select(Q, SelectionType.REPLACE, 1, true); R.masks.push(keep(d, ${q(mask)}, 0, 0, W, H));`);
    const { docId } = await this.currentDoc(), p = (await this.g.probe(docId, 20)).doc!;
    if (!p.channels.includes(mask)) throw new Problem(`No mask named "${mask}". Masks: ${p.channels.join(', ') || 'none yet'}.`);
    if (p.layers.includes(layer)) throw new Problem(`There is already a removal named "${name}" in the document. Give this one another name.`);
    const m = await this.maskArea(docId, mask);
    if (!m) throw new Problem(`The mask "${mask}" is empty.`);
    if (m.coverage > MAX_SELECTED) throw new Problem(`The mask covers ${m.coverage.toFixed(1)}% of the picture; at most ${MAX_SELECTED}%. Nothing was sent.`);
    const ps = this.s.ps!, r: Removal = { name, mask, layer, phase: 'proposed', at: new Date().toISOString(), coverage: m.coverage, bounds: m.bounds, code: this.newCode(), base: { state: ps.state, index: ps.index! }, alternatives: [], shown: 0 };
    if (r.base.index === undefined) throw new Problem('PhotoBridge does not know which history step the document is on, so the removal could not be taken back safely. Nothing was sent.');
    this.s.removal = r; this.save();
    record('generative.jsonl', { session: this.s.name, event: 'proposed', name, mask, coverage: m.coverage, code: r.code });
    return r;
  }
  /** The mask as a picture (for checking afterwards), its coverage in % and its bounds in px. */
  private async maskArea(docId: number, mask: string): Promise<{ file: string; coverage: number; bounds: [number, number, number, number] } | null> {
    mkdirSync(this.p('before'), { recursive: true }); const file = this.p('before', 'object-mask.tif');
    await this.exportFrom(docId, [{ path: file, format: 'tif8', overlays: [{ name: mask, rgb: [255, 255, 255] }], maskOnly: true }]);
    const { data, info } = await sharp(file, { limitInputPixels: false }).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
    let sum = 0, x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let y = 0, i = 0; y < info.height; y++) for (let x = 0; x < info.width; x++, i++) if (data[i]! > 2) { sum += data[i]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    return x1 < 0 ? null : { file, coverage: (100 * sum) / 255 / data.length, bounds: [x0, y0, x1 + 1, y1 + 1] };
  }
  /** Step 2, only with Ted's code: the one place where picture data leaves the Mac. Runs on in the background; collect with removalResult. */
  async startRemoval(code: string): Promise<void> {
    this.requirePs(); this.finished(); const r = this.s.removal;
    if (!r || r.phase !== 'proposed') throw new Problem(r ? 'This removal has already been generated.' : 'Propose the removal first. Nothing was sent.');
    if (code.trim().toUpperCase() !== r.code) throw new Problem('That is not the current approval code. Nothing was sent.');
    const { docId } = await this.currentDoc(), ps = this.s.ps!;
    if (ps.state !== r.base.state || ps.index !== r.base.index) { this.s.removal = null; this.save(); throw new Problem('The document changed after this removal was proposed, so the code is cancelled and nothing was sent. Propose it again.'); }
    await this.exportFrom(docId, [{ path: this.p('before', 'object-before.tif'), format: 'tif8', exact: this.p('before', 'object-before-exact.tif') }]);
    const m = await this.maskArea(docId, r.mask); if (!m || m.bounds.join() !== r.bounds.join() || Math.abs(m.coverage - r.coverage) > 0.01) throw new Problem('The mask is not the one Ted approved. Nothing was sent.');
    const model = chosenModel(); if (model && !isAdobeModel(model)) throw new Problem(`Photoshop's Generative Fill is set to another company's model ("${model}"), and Ted approved Adobe's only. Nothing was sent. Ask Ted to choose Adobe's Firefly model in Photoshop's Generative Fill bar, then restart Photoshop so the choice is saved, and try again with the same code.`);
    const fake = fakeFill(); r.phase = 'generating'; r.sentAt = Date.now(); this.save();
    record('generative.jsonl', { session: this.s.name, event: fake ? 'sent (test stand-in)' : 'sent to Adobe', name: r.name, code, coverage: r.coverage });
    this.generating = (async () => {
      try {
        const e = await this.psEdit<{ ms: number; model: string }>(`remove object ${r.name}`, `${GENERATE_JS} pbGenerate(d, R, ${q(r.mask)}, ${q(r.layer)}, ${q(fake)});`, 170,
          (st, x) => (!isAdobeModel(x.model) ? `Photoshop used the model "${x.model}", which is not Adobe's, or did not say which it used. Part of the picture has already been sent to it: tell Ted` : !st.layers.includes(r.layer) ? 'the generated layer is missing' : st.hidden.length ? `layers were left hidden: ${st.hidden.join(', ')}` : null), true);
        record('generative.jsonl', { session: this.s.name, event: 'generated', name: r.name, ms: e.result.ms, model: e.result.model });
        await this.collect(r);
      } catch (e) { await this.failedRemoval(r, e as Error); }
    })();
    this.generating.catch(() => {});
  }
  /** Nothing unchecked or half-made is left behind. */
  private async failedRemoval(r: Removal, e: Error): Promise<never> {
    record('generative.jsonl', { session: this.s.name, event: 'failed', name: r.name, error: e.message.slice(0, 300) });
    if (e instanceof Blocked || e instanceof Busy) throw e; // the outcome isn't known yet: stays "generating", and result or discard settles it
    let back = ''; try { await this.revertRemoval(r.base); back = 'The picture is as it was before.'; } catch (x) { throw new Problem(`${e.message} The document could NOT be put back automatically (${(x as Error).message}). Ask Ted to look at it before continuing.`); }
    this.s.removal = null; this.save();
    throw new Problem(`The removal failed and nothing was kept: ${e.message} ${back} The request may still have used generative credits.`);
  }
  /** Every alternative is exported and checked over the whole picture against the picture before. */
  private async collect(r: Removal): Promise<void> {
    const { docId } = await this.currentDoc(), before = this.p('before', 'object-before-exact.tif'), now = this.p('before', 'object-after-exact.tif'), area = await allowedArea(this.p('before', 'object-mask.tif'));
    r.alternatives = [];
    for (let i = 0; i < 4; i++) {
      if (i || !fakeFill()) try { await this.showAlternative(r, i); } catch (e) { if (i && e instanceof Refused && /invalid parameters|not be available|made no change|made exactly|General Photoshop/i.test(e.message)) break; throw e; }
      const file = this.p('before', `object-alternative-${i + 1}.tif`); await this.exportFrom(docId, [{ path: file, format: 'tif8', exact: now }]);
      const c = await checkFill(before, now, area); record('generative.jsonl', { session: this.s.name, event: 'checked', name: r.name, alternative: i + 1, ...c });
      if (c.outside) throw new Problem(`Alternative ${i + 1} changed ${c.outside} pixels more than ${MARGIN} px outside the selection (${strayText(c.stray!)}). Do not try again with another selection: that would use more credits, and the selection is probably not the cause. Tell Ted that Claude Code should look at it; the pictures it needs are kept.`);
      if (!c.inside) throw new Problem('It made no visible difference.');
      r.alternatives.push({ n: i + 1, file, mean: Math.round(c.mean * 10) / 10 }); r.shown = i + 1;
    }
    if (r.alternatives.length > 1) { await this.showAlternative(r, 0); r.shown = 1; }
    for (const f of [before, now]) rmSync(f, { force: true }); // kept only if a check fails, to find out why
    r.phase = 'review'; r.code = this.newCode(); this.save();
  }
  private async showAlternative(r: Removal, i: number) {
    const ps = this.s.ps!, was = { state: ps.state, index: ps.index };
    try { await this.psEdit(`alternative ${i + 1} ${r.name}`, `${GENERATE_JS} pbAlternative(d, R, ${q(r.layer)}, ${i});`, 60, undefined, true); }
    catch (e) { if (i === 0 && e instanceof Refused && /made no change/.test(e.message)) { ps.state = was.state; ps.index = was.index; return; } throw e; } // already shown
  }
  /** Waits for a generation, up to waitMs. After a restart, or an answer lost on the way, works out from the document's history what happened. */
  async removalResult(waitMs: number): Promise<Removal | null> {
    const r = this.s.removal; if (!r) throw new Problem('There is no removal under way. If one just failed, nothing was kept.');
    if (r.phase === 'proposed') throw new Problem('This removal has not been approved, so nothing was sent.');
    if (this.generating) { const p = this.generating; let t: NodeJS.Timeout; const done = await Promise.race([p.then(() => true), new Promise<false>((z) => { t = setTimeout(() => z(false), waitMs); })]).finally(() => { clearTimeout(t); }).catch((e) => { this.generating = null; throw e; }); if (!done) return null; this.generating = null; return this.s.removal!; }
    if (r.phase === 'generating') {
      if (this.g.outstanding && !(await this.g.reconcile())) throw new Blocked('Photoshop has not answered yet, so it is not known whether the removal was made. Try again shortly.');
      const ps = this.s.ps!, until = Date.now() + waitMs; let pr = await this.settledRemoval(r);
      while (!pr && Date.now() < until) { await new Promise((z) => setTimeout(z, 2000)); pr = await this.settledRemoval(r); }
      if (!pr) return null; // Photoshop is still generating
      const d = pr.doc; if (!d) throw new Problem('The Photoshop working document is not open. Ask Ted whether it was closed.');
      const made = d.history.findIndex((h, i) => i > r.base.index && /^PB \S+ remove object /.test(h));
      if (made < 0) { if (d.state !== r.base.state) throw new Problem(`The document has changes PhotoBridge doesn't recognize ("${d.state}"). Ask Ted to look at it.`); this.s.removal = null; this.save(); throw new Problem('The removal was interrupted before anything was added; the picture is unchanged. The request may still have used generative credits. Propose it again if Ted wants to retry.'); }
      ps.state = d.state; ps.index = d.stateIndex; this.save();
      try { await this.collect(r); } catch (e) { await this.failedRemoval(r, e as Error); }
    }
    return this.s.removal!;
  }
  /** After a restart: the document once the generation is over, or null while it may still be running. Photoshop can answer in the middle of it,
   *  with the step already in the history, so only the finished layer with nothing hidden counts, or more time than a generation can take. */
  private async settledRemoval(r: Removal) {
    const pr = await this.g.probe(this.s.ps!.docId, 20).catch((e) => { if (e instanceof Busy) return null; throw e; });
    if (!pr || !pr.doc) return pr;
    return (pr.doc.layers.includes(r.layer) && !pr.doc.hidden.length) || Date.now() - (r.sentAt ?? 0) > 185000 ? pr : null;
  }
  async pickAlternative(n: number): Promise<Removal> {
    const r = this.reviewing(); if (!r.alternatives.some((a) => a.n === n)) throw new Problem(`There is no alternative ${n}: there ${r.alternatives.length === 1 ? 'is 1' : `are ${r.alternatives.length}`}.`);
    await this.currentDoc(); if (n !== r.shown) { await this.showAlternative(r, n - 1); r.shown = n; r.code = this.newCode(); this.save(); }
    return r;
  }
  private reviewing(): Removal { const r = this.s.removal; if (!r || r.phase !== 'review') throw new Problem(r?.phase === 'generating' ? 'It is still being generated: call step "result" first.' : 'There is no generated removal to review.'); return r; }
  async keepRemoval(code: string): Promise<Removal> {
    this.requirePs(); const r = this.reviewing(); await this.currentDoc();
    if (code.trim().toUpperCase() !== r.code) throw new Problem('That is not the code for the alternative now shown. Nothing was changed: it still waits for Ted.');
    (this.s.removals ??= []).push({ name: r.name, layer: r.layer, alternative: r.shown, of: r.alternatives.length, keptAt: new Date().toISOString(), code: r.code, endState: this.s.ps!.state, base: r.base });
    this.s.removal = null; this.save(); record('generative.jsonl', { session: this.s.name, event: 'kept', name: r.name, alternative: r.shown, code: r.code });
    return r;
  }
  async discardRemoval(): Promise<string> {
    this.requirePs(); const r = this.s.removal; if (!r) throw new Problem('There is no removal to discard.');
    if (this.generating) throw new Problem('It is still being generated: call step "result" first, then discard it.');
    let how = `The document is back at "${r.base.state}", and the generated layer is gone.`;
    if (r.phase !== 'proposed') { if (this.g.outstanding && !(await this.g.reconcile())) throw new Blocked('Photoshop has not answered yet. Try again shortly.'); if (r.phase === 'generating' && !(await this.settledRemoval(r))) throw new Problem('It is still being generated: call step "result" first, then discard it.'); try { await this.revertRemoval(r.base); } catch (e) { if (!(e instanceof Problem)) throw e; await this.dropRemovalLayer(r); how = 'The generated layer was deleted, leaving everything else as it is.'; } }
    this.s.removal = null; this.save(); record('generative.jsonl', { session: this.s.name, event: 'discarded', name: r.name, phase: r.phase });
    return r.phase === 'proposed' ? 'The proposal is cancelled. Nothing was sent.' : `Discarded "${r.name}". ${how}`;
  }
  /** When the step before the removal is no longer in the history (the document was reopened, or Ted worked on it since): delete just that layer. */
  private async dropRemovalLayer(r: Removal) {
    await this.psEdit(`discard ${r.name}`, `var t = null; for (var i = 0; i < d.layers.length; i++) if (d.layers[i].name === ${q(r.layer)}) t = d.layers[i]; if (!t) throw new Error('the generated layer is not there'); t.remove();`, 60, (st) => (st.layers.includes(r.layer) ? 'the generated layer is still there' : null), true);
  }
  /** Back to the step before a removal, only if every later step is the removal's own. */
  private async revertRemoval(base: { state: string; index: number }) {
    await this.settleVisibility(); const ps = this.s.ps!;
    const r = await this.g.act<any>('take back removal', `var d = docById(${ps.docId}); if (!d) return J({status:'refused', reason:'the document is not open'}); if (docPath(d) !== ${q(ps.path)}) return J({status:'refused', reason:'it is not the working document'}); app.activeDocument = d;
      var hs = d.historyStates; if (hs.length <= ${base.index} || hs[${base.index}].name !== ${q(base.state)}) return J({status:'refused', reason:'the step before the removal is no longer in the history'});
      var at = hs.length - 1; while (at > ${base.index} && hs[at] != d.activeHistoryState) at--; // steps after the current one were already undone
      for (var i = ${base.index} + 1; i <= at; i++) if (!/^PB [^ ]+ (remove object|alternative) /.test(hs[i].name)) return J({status:'refused', reason:'there are other changes after it: ' + hs[i].name});
      live(); d.activeHistoryState = hs[${base.index}];
      (function show(c){ for (var i=0;i<c.length;i++) { if (!c[i].visible) c[i].visible = true; if (c[i].typename === 'LayerSet') show(c[i].layers); } })(d.layers); // going back in history does not undo visibility set by script; no edit starts with hidden layers
      return J({status: d.activeHistoryState.name === ${q(base.state)} && docState(d).hidden.length === 0 ? 'applied' : 'refused', reason:'Photoshop did not return cleanly to that step'});`, 60);
    if (r.status !== 'applied') throw new Problem(`The removal was not taken back: ${r.reason}.`);
    ps.state = base.state; ps.index = base.index; this.save();
  }

  // ---- DustMagic ----
  async dustmagicStart(mode: 'interactive' | 'auto'): Promise<string> {
    this.requirePs(); this.noOpenRemoval();
    await this.settleVisibility();
    if (this.s.dustmagic) throw new Problem('A DustMagic handoff is already open. Call dustmagic_finish.');
    const running = await run('/usr/bin/pgrep', ['-x', 'DustMagic']);
    if (running.code === 0) throw new Problem('DustMagic is already running. Ask Ted to finish or quit it first.');
    const { docId: now } = await this.currentDoc(); // refuses on outside changes, hidden layers or an earlier step
    const noisy = ((await this.g.probe(now, 20)).doc?.layers ?? []).filter((l) => l.endsWith(NOISE_SUFFIX)); // these are copies of the pixels, so they would cover the newly cleaned layer
    if (noisy.length) throw new Problem(`Noise has already been reduced (${noisy.map((l) => `"${l}"`).join(', ')}), and that layer would hide DustMagic's cleaning. Remove it first (reduce_noise with the same name and both amounts 0), use DustMagic, then reduce the noise again.`);
    const ps = this.s.ps!;
    const n = rows('dustmagic.jsonl').filter((r) => r.session === this.s.name && r.event === 'start').length + 1;
    mkdirSync(this.p('dustmagic'), { recursive: true });
    const tiff = this.p('dustmagic', `${this.s.stem}-dm${n}.tif`);
    // The base pixels only: adjustment layers are left out, so the cleaned layer can go under them without doubling them.
    await this.g.act('export for DustMagic', `var d = docById(${ps.docId}); if (!d || docPath(d) !== ${q(ps.path)}) throw new Error('identity'); app.activeDocument = d;
      if (d.activeHistoryState.name !== ${q(ps.state)}) throw new Error('state changed outside PhotoBridge');
      live(); var dup = d.duplicate('pb_dm', false);
      for (var i = dup.layers.length - 1; i >= 0; i--) { var l = dup.layers[i]; if (l.typename === 'ArtLayer' && l.kind !== LayerKind.NORMAL) l.remove(); else if (!l.visible) l.remove(); }
      dup.flatten(); dropMasks(dup);
      var t = new TiffSaveOptions(); t.imageCompression = TIFFEncoding.NONE; t.embedColorProfile = true; t.layers = false; t.alphaChannels = false; t.spotColor = false;
      dup.saveAs(File(${q(tiff)}), t, false); dup.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 120);
    const list = this.p('dustmagic', '_filelist.txt'); writeFileSync(list, `${tiff}\n`);
    const report = mode === 'auto' ? this.p('dustmagic', `_report-${n}.txt`) : null;
    const args = ['-W', '-n', '-a', DUSTMAGIC, '--args', '--filelist', list, '--host', 'photoshop', ...(report ? ['--clean', '--resolution', 'full', '--report', report] : [])];
    const child = spawn('/usr/bin/open', args, { detached: true, stdio: 'ignore' }); child.unref();
    this.s.dustmagic = { pid: child.pid!, tiff, exportedMtime: statSync(tiff).mtimeMs, startedAt: Date.now(), mode, report, base: ps.state };
    this.save();
    record('dustmagic.jsonl', { session: this.s.name, event: 'start', mode, tiff: path.basename(tiff) });
    return mode === 'interactive'
      ? 'DustMagic is opening with the image (base pixels, without adjustment layers). Ted works in DustMagic, then uses "Save Brushed Image" and "Return to Photoshop". Call dustmagic_finish when Ted says he is done.'
      : 'DustMagic is cleaning the image automatically. Call dustmagic_finish in about 20 seconds.';
  }
  private alive(pid: number) { try { process.kill(pid, 0); return true; } catch { return false; } }
  async dustmagicFinish(waitSec: number): Promise<string> {
    this.requirePs();
    await this.settleVisibility();
    const dm = this.s.dustmagic; if (!dm) throw new Problem('No DustMagic handoff is open.');
    const until = Date.now() + Math.min(50, Math.max(0, waitSec)) * 1000;
    while (this.alive(dm.pid) && Date.now() < until) await new Promise((r) => setTimeout(r, 1000));
    if (this.alive(dm.pid)) return `DustMagic is still open (${Math.round((Date.now() - dm.startedAt) / 1000)} s so far). Nothing imported yet. Call dustmagic_finish again when Ted has returned to Photoshop.`;
    const waited = Math.round((Date.now() - dm.startedAt) / 1000);
    const saved = existsSync(dm.tiff) && statSync(dm.tiff).mtimeMs > dm.exportedMtime;
    const rep = dm.report && existsSync(dm.report) ? readFileSync(dm.report, 'utf-8').slice(0, 300) : null;
    this.s.dustmagic = null; this.save();
    record('dustmagic.jsonl', { session: this.s.name, event: 'returned', mode: dm.mode, waitedSec: waited, saved, report: rep });
    if (!saved) return `DustMagic closed after ${waited} s without saving a cleaned image${rep ? ` (report: ${rep})` : ''}. Nothing was imported; the document is unchanged.`;
    const r = await this.psEdit<any>('DustMagic Cleaned', `
      var base = null; for (var i = d.layers.length - 1; i >= 0; i--) { var l = d.layers[i]; if (l.kind === LayerKind.NORMAL && l.name !== 'DustMagic Cleaned') { base = l; } }
      var src = pbOpen(File(${q(dm.tiff)})); src.selection.selectAll(); src.selection.copy(); src.close(SaveOptions.DONOTSAVECHANGES);
      app.activeDocument = d; var olds = []; for (var i=0;i<d.layers.length;i++) if (d.layers[i].name === 'DustMagic Cleaned') olds.push(d.layers[i]);
      var top = olds.length ? olds[0] : d.layers[d.layers.length - 1]; d.activeLayer = top;
      var pasted = d.paste(); pasted.name = 'DustMagic Cleaned'; try { app.purge(PurgeTarget.CLIPBOARDCACHE); } catch (e) {} // left there, Photoshop complains that it is too big whenever Ted switches away from it
      for (var i=0;i<olds.length;i++) olds[i].remove();
      // Directly above the base pixels: below every adjustment layer.
      var bottom = d.layers[d.layers.length - 1]; pasted.move(bottom, ElementPlacement.PLACEBEFORE);
      var b = pasted.bounds; R.bounds = [b[0].as('px'), b[1].as('px'), b[2].as('px'), b[3].as('px')]; R.W = d.width.as('px'); R.H = d.height.as('px'); R.replaced = olds.length;`, 180,
      (s, res) => (res.bounds[0] === 0 && res.bounds[1] === 0 && res.bounds[2] === res.W && res.bounds[3] === res.H && s.layers.includes('DustMagic Cleaned') ? null : `the cleaned layer is not aligned with the image (${JSON.stringify(res.bounds)})`));
    return `DustMagic returned after ${waited} s. The cleaned image is now the layer "DustMagic Cleaned", directly above the original pixels and below any adjustment layers${r.result.replaced ? ' (it replaced the previous cleaned layer)' : ''}.`;
  }

  // ---- Files ----
  async saveAndExport(): Promise<{ jpg: string; psd: string | null; report: string }> {
    this.noOpenRemoval();
    const { docId } = await this.currentDoc();
    let psd: string | null = null;
    if (this.s.phase === 'photoshop') {
      const ps = this.s.ps!;
      await this.g.act('save PSD', `var d = docById(${ps.docId}); if (!d || docPath(d) !== ${q(ps.path)}) throw new Error('identity'); app.activeDocument = d;
        if (d.activeHistoryState.name !== ${q(ps.state)}) throw new Error('the document has changes made outside PhotoBridge'); live(); d.save(); return J(true);`, 120);
      psd = ps.path;
    }
    mkdirSync(this.p('out'), { recursive: true });
    let jpg = this.p('out', `${this.s.stem}-PhotoBridge.jpg`);
    for (let i = 2; existsSync(jpg); i++) jpg = this.p('out', `${this.s.stem}-PhotoBridge-${i}.jpg`);
    await this.exportFrom(docId, [{ path: jpg, format: 'jpg', quality: 12 }]);
    await this.copyMetadata(jpg);
    this.s.counters.exports++; this.save();
    return { jpg, psd, report: await this.verify(jpg, psd) };
  }
  /** ISO and lens of a NEF whose standard fields lack them: older Nikons keep these only in their private data. */
  private get nikon() { return /\.nef$/i.test(this.metaSource) ? nikonTags(this.metaSource) : null; }
  /** Capture date, time zone, location and camera into the exported JPEG, for photos and slides alike (agreed for the pilot, 2026-12-20).
   *  A slide's dates are the scanning camera's clock and are copied unchanged; Tedography keeps the slide's real date itself.
   *  Pixels are already turned upright, so the JPEG's orientation is set to normal. The source copy is only read. */
  async copyMetadata(jpg: string) {
    const nk = this.nikon, extra = nk ? [...(nk.iso ? [`-EXIF:ISO=${nk.iso}`] : []), ...(nk.lens ? [`-EXIF:LensModel=${nk.lens}`] : [])] : [];
    // Photoshop fills in fields a JPEG or TIFF lacks from Lightroom's own notes inside it (such as fractions of a second): only the original's own count.
    const clear = this.s.exact ? [...META.map((t) => `-${t}=`), '-GPS:all='] : [];
    const r = await run('/usr/local/bin/exiftool', ['-n', '-overwrite_original', ...clear, '-TagsFromFile', this.metaSource, ...META.map((t) => `-${t}`), '-GPS:all', '-Orientation=1', ...extra, jpg] /* -n: exact values, not rounded for display */);
    if (r.code !== 0) throw new Problem(`The JPEG was exported, but copying the ${this.s.kind ?? 'slide'}'s metadata into it failed: ${(r.err || r.out).trim().slice(0, 200)}`);
  }
  /** Compares the JPEG's metadata with the source's, telling missing tags from changed ones; and checks the picture is upright exactly once.
   *  The one intended difference is the orientation tag, set to 1 because the pixels are turned upright. */
  async checkMetadata(jpg: string): Promise<string[]> {
    if (!existsSync(this.metaSource)) return [`PROBLEM: the metadata cannot be checked: ${this.metaSource} was not found.`];
    const read = async (f: string) => JSON.parse((await run('/usr/local/bin/exiftool', ['-json', '-n', ...META.map((t) => `-${t}`), '-GPSLatitude', '-GPSLongitude', '-GPSAltitude', '-Orientation', '-ImageWidth', '-ImageHeight', f])).out)[0];
    const src = await read(this.metaSource), out = await read(jpg), lines: string[] = [], slide = this.s.kind !== 'photo', nk = this.nikon;
    if (nk?.iso) src.ISO = nk.iso; if (nk?.lens) src.LensModel = nk.lens; // copied from Nikon's private data into the standard fields
    const tags = [...META, 'GPSLatitude', 'GPSLongitude', 'GPSAltitude'].map((t) => t.replace(/^EXIF:/, ''));
    const present = tags.filter((t) => src[t] !== undefined);
    const missing = present.filter((t) => out[t] === undefined), changed = present.filter((t) => out[t] !== undefined && !sameTag(t, src[t], out[t]));
    const added = tags.filter((t) => src[t] === undefined && out[t] !== undefined);
    const bad = [...missing.map((t) => `${t} missing (was ${src[t]})`), ...changed.map((t) => `${t} changed ${src[t]} → ${out[t]}`), ...added.map((t) => `${t} added (${out[t]}), not in the original`)];
    const dates = present.filter((t) => /Date|Offset|GPS/.test(t));
    lines.push(bad.length ? `PROBLEM: metadata differs from the original: ${bad.join('; ')}` : `Metadata: ${present.length} tags match the original (${dates.join(', ') || 'no date or location in the original'}).`);
    if (slide && dates.some((t) => /Date/.test(t))) lines.push(`Slide dates: copied unchanged from the scan file. They are the scanning camera's clock (about 259 days slow), not the scan date or the slide's own date; Tedography keeps the slide's date separately.`);
    const d = displayedSize(readCrop(this.xml, this.orientation0)), portrait = d.height > d.width, jp = out.ImageHeight > out.ImageWidth;
    const o = out.Orientation ?? 1, o0 = this.s.startedFrom?.kind === 'version' ? this.orientation0 : src.Orientation ?? 1;
    lines.push(o === 1 && portrait === jp ? `Orientation: upright once (${portrait ? 'portrait' : 'landscape'}, orientation tag ${out.Orientation ?? 'absent'}${o0 !== 1 ? `; the original's tag ${o0} was applied to the pixels and set to 1, as intended` : ''}).` : `PROBLEM: orientation: the JPEG is ${jp ? 'portrait' : 'landscape'} with orientation tag ${o}; expected ${portrait ? 'portrait' : 'landscape'} with tag 1 or none.`);
    return lines;
  }
  /** This picture's own original, and the other files fingerprinted at setup (its existing finished edits). Each is re-hashed and reported on its own line.
   *  A file that can't be read is a problem: an original that can't be verified is never reported as unchanged. */
  checkOriginals(): string[] {
    const lines: string[] = [], src = this.s.source, want = this.s.sourceSha ?? this.s.startArwSha;
    const hash = (f: string): string | null => { try { return sha(f); } catch { return null; } };
    if (!src) lines.push('PROBLEM: this session did not record where its original is (set up before 2026-12-20), so the original cannot be verified.');
    else { const h = existsSync(src) ? hash(src) : null;
      lines.push(h === want ? `Original (${src}): unchanged (SHA-256 ${want.slice(0, 12)}…, as at setup).` : h ? `PROBLEM: the original (${src}) has changed since setup (SHA-256 now ${h.slice(0, 12)}…, was ${want.slice(0, 12)}…).` : `PROBLEM: the original (${src}) could not be read${existsSync(src) ? '' : ': not found (is the drive connected?)'}, so it cannot be verified.`); }
    const prot = this.s.protect ?? [];
    if (!this.s.protect) lines.push('Existing finished edits: not fingerprinted for this session (set up before 2026-12-20).');
    else if (!prot.length) lines.push('Existing finished edits: none found at setup.');
    else {
      const bad = prot.flatMap((p) => { const h = existsSync(p.path) ? hash(p.path) : null; return h === p.sha ? [] : [`${path.basename(p.path)} ${h ? 'changed' : existsSync(p.path) ? 'unreadable' : 'missing'}`]; });
      lines.push(bad.length ? `PROBLEM: existing finished edits: ${bad.join('; ')} (of ${prot.length} fingerprinted at setup).` : `Existing finished edits: all ${prot.length} unchanged (${prot.map((p) => path.basename(p.path)).join(', ').slice(0, 300)}).`);
    }
    return lines;
  }
  async verify(jpg?: string | null, psd?: string | null): Promise<string> {
    const lines: string[] = [];
    lines.push(sha(this.s.arw) === this.s.startArwSha ? `Source copy (${path.basename(this.s.arw)}): unchanged (SHA-256 matches the start).` : `PROBLEM: the source copy (${path.basename(this.s.arw)}) changed.`);
    const from = this.s.startedFrom?.kind === 'version' ? this.s.startedFrom : null, what = from ? 'version Ted chose' : 'original';
    if (this.s.exact) lines.push(existsSync(this.s.exact) && sha(this.s.exact) === (from?.sha ?? this.s.sourceSha) ? `Exact copy of the ${what} (${path.basename(this.s.exact)}): unchanged.` : `PROBLEM: the session's exact copy of the ${what} (${path.basename(this.s.exact)}) changed or is missing.`);
    lines.push(...this.checkOriginals());
    if (this.s.stem.toUpperCase() === 'DSC02703') { // Stage C's reference list: Ted's finished DSC02703 (Hand Edits/T002) and the Stage C originals
      const orig = path.join(process.env.HOME!, 'PhotoBridgeTrials/stage-c/log/originals.sha256');
      const chk = await run('/bin/zsh', ['-c', `cd "/Volumes/ShMedia/Tedography/Slides/Hand Edits/T002" && shasum -a 256 -c "${orig}" 2>&1 | tail -20`], 180000);
      lines.push(chk.code === 0 ? 'Ted\'s finished DSC02703 files (Hand Edits/T002) and the other Stage C originals: unchanged.' : `PROBLEM: Stage C fingerprint check did not pass: ${chk.out.trim().split('\n').filter((l) => !/OK$/.test(l)).join('; ').slice(0, 300)}`);
    }
    const exif = async (f: string) => JSON.parse((await run('/usr/local/bin/exiftool', ['-json', '-n', '-ImageWidth', '-ImageHeight', '-BitsPerSample', '-ProfileDescription', '-ColorComponents', '-Layers', '-LayerNames', '-AlphaChannelsNames', '-NumChannels', f])).out)[0];
    for (const f of [jpg, psd].filter(Boolean) as string[]) {
      if (!existsSync(f)) { lines.push(`MISSING: ${path.basename(f)}`); continue; }
      const e = await exif(f), st = statSync(f);
      if (f.endsWith('.jpg')) {
        const m = await sharp(f).metadata();
        lines.push(`${path.basename(f)}: ${e.ImageWidth} × ${e.ImageHeight}, ${m.channels} channels (no alpha: ${m.channels === 3 && !m.hasAlpha}), 8-bit, ${e.ProfileDescription}, ${(st.size / MiB).toFixed(1)} MB, SHA-256 ${sha(f).slice(0, 12)}…`);
        lines.push(...(await this.checkMetadata(f)));
      } else {
        const names = Array.isArray(e.LayerNames) ? e.LayerNames.join(', ') : e.LayerNames;
        lines.push(`${path.basename(f)}: ${e.ImageWidth} × ${e.ImageHeight}, ${psdBits(f)}-bit, ${e.ProfileDescription}, layers [${names ?? '?'}], kept masks [${e.AlphaChannelsNames ?? 'none'}], ${(st.size / MiB).toFixed(0)} MB.`);
      }
    }
    return lines.join('\n');
  }

  // ---- Delivery (pilot step 3) ----
  /** The document still is the delivered version plus this revision's changes (not a new render after return_to_raw): Ted compares with that version. */
  get onDelivered() { return !!this.s.revision?.psd && this.s.phase === 'photoshop' && this.s.ps?.path === this.s.revision.psd; }
  /** The JPEG's name in Tedography: the first version not used yet. Import puts it beside the original and never overwrites, so that folder counts too. */
  private photoName(working: string): string {
    const used = new Set([...(this.s.revision?.earlier ?? []), ...(this.s.startedFrom?.earlier ?? [])].map((n) => n.toLowerCase())), dirs = [roots().returned, ...(this.s.source ? [path.dirname(this.s.source)] : [])];
    for (let n = 1; n < 1000; n++) { const f = names.photoJpg(working)(n); if (!used.has(f.toLowerCase()) && !dirs.some((d) => existsSync(path.join(d, f)))) return f; }
    throw new Problem(`No free name is left for ${working}. Nothing was delivered.`);
  }
  /** Import takes "…_v2.jpg" before "….jpg", so a NEF's earlier version still waiting would end up as the photo's display. */
  private noEarlierWaiting() {
    const t = this.s.target; if (t?.kind !== 'photo' || !t.replaces) return;
    const w = this.s.revision || this.s.startedFrom ? waitingReturns(t.working) : [];
    if (w.length) throw new Problem(`The earlier version ${w.join(', ')} has not been imported yet. Importing both together could leave the earlier one as this photo's display. Ask Ted to use Import Edited Files in Tedography's Edit Queue first, then continue. Nothing was delivered.`);
  }
  private finished() {
    if (this.s.delivering) throw new Problem(`An earlier delivery from this session (code ${this.s.delivering.code}, ${this.s.delivering.at}) did not finish. ${this.s.delivering.placed.length ? `It had written, and left in place: ${this.s.delivering.placed.map((f) => `${f.role}: ${f.path}`).join('; ')}.` : 'It had written nothing.'} Nothing more is done from this session, so nothing is delivered twice. Tell Ted exactly this; Claude Code checks it.`);
    if (this.s.delivered) throw new Problem(`This session was already delivered (${this.s.delivered.at}): ${this.s.delivered.files.map((f) => path.basename(f.path)).join(', ')}. Nothing more is delivered from it.`);
    if (this.s.closed) throw new Problem(`This session was closed without delivery (${this.s.closed.outcome}). Nothing is delivered from it.`);
  }
  /** Saves, exports and checks everything, compares the JPEG with the flattened document, and issues an approval code tied to
   *  the exact files. Ted approves in the chat by repeating the code; deliver() then places exactly these files. */
  async requestDelivery(): Promise<string> {
    this.finished();
    const t = this.s.target;
    if (!t) throw new Problem('This session was not started from files Tedography prepared (start.ts), so it has nowhere to deliver to. Nothing was delivered.');
    this.noEarlierWaiting();
    const { docId } = await this.currentDoc();
    const r = await this.saveAndExport();
    if (/PROBLEM|MISSING|did not pass/.test(r.report)) { this.s.pending = null; this.save(); throw new Problem(`The checks found a problem, so no approval code was issued:\n${r.report}`); }
    const flat = this.p('work', `${this.s.stem}-flattened-check.tif`);
    await this.exportFrom(docId, [{ path: flat, format: 'tif8' }]);
    let diff: number;
    try {
      const px = async (f: string) => (await sharp(f).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }));
      const [a, b] = [await px(r.jpg), await px(flat)];
      if (a.info.width !== b.info.width || a.info.height !== b.info.height) throw new Problem(`The JPEG is ${a.info.width} × ${a.info.height} but the document is ${b.info.width} × ${b.info.height}. No approval code was issued.`);
      let sum = 0; for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i]! - b.data[i]!); diff = sum / a.data.length;
    } finally { rmSync(flat, { force: true }); }
    if (diff > 2) throw new Problem(`The JPEG differs from the flattened document by ${diff.toFixed(2)} levels on average (more than JPEG compression explains). No approval code was issued.`);
    let fr: FramingReport | null = null, frText: string;
    try {
      fr = await framingReport({ kind: t.kind, startCrop: this.startCrop, currentCrop: readCrop(this.xml, this.orientation0), photoshopStart: this.s.ps ? this.p('before', 'photoshop-start.tif') : null, finalJpg: r.jpg });
      if (this.onDelivered && this.s.revision!.framing) fr = sinceDelivered(this.s.revision!.framing, fr);
      frText = describeFraming(fr);
    } catch (e) { frText = `Framing: PhotoBridge could not measure the framing (${(e as Error).message}); describe the crop in your report.`; }
    const ALPHA = 'ACDEFGHJKMNPQRTUVWXY3479', code = Array.from({ length: 4 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
    this.s.pending = { code, jpg: r.jpg, jpgSha: sha(r.jpg), psd: r.psd, psdSha: r.psd ? sha(r.psd) : null, rev: this.s.rev, psState: this.s.ps?.state ?? null, at: new Date().toISOString(), framing: fr };
    this.save();
    record('deliveries.jsonl', { session: this.s.name, event: 'code issued', code, jpg: this.s.pending.jpgSha, psd: this.s.pending.psdSha, framing: fr });
    return `${r.report}\nJPEG against the flattened document: ${diff.toFixed(2)} levels on average (JPEG compression).\n${frText}${this.approvalText(fr ? '' : frText)}`;
  }
  /** What ChatGPT shows Ted with an approval code. */
  approvalText(framingProblem = ''): string {
    const t = this.s.target!, code = this.s.pending!.code;
    const where = t.kind === 'slide'
      ? `the JPEG and the master PSD into ${t.batchDir}, and your Camera Raw settings into the slide's working sidecar if it is still as SlideScan prepared it. Ted then uses Use Finished Edit as Display… → Replace in Tedography.`
      : `the master PSD and settings into ${path.join(roots().masters, 'Digital Photos', t.working)}, then the JPEG into ${roots().returned} as ${this.photoName(t.working)}. Tedography then imports it by itself${t.replaces ? ', which replaces this photo\'s display and keeps the earlier one for Restore' : this.s.revision ? ', which adds the revision as a photo of its own; the earlier edited version stays' : ''}.`;
    const gen = this.s.removals?.length ? `\nGENERATED CONTENT: ${this.s.removals.map((x) => `"${x.name}"`).join(', ')} removed with Adobe Generative Fill, as Ted approved. Say so in what you show Ted.` : '';
    return `${gen}\n${framingProblem ? 'Describe the crop' : 'Include the framing'} in what you show Ted, with your reason for any crop (or for leaving the framing as it is).\n\nAPPROVAL CODE: ${code}\nIn ONE message, show Ted the result (what you changed, how to flip through the comparison in Preview) and ask for ONE approval, which accepts the picture and delivers it: he repeats the code ("approve ${code}"). If you offer choices to click, make them "Approve ${code}" and "Make changes". Don't ask separately whether he likes the picture. Delivery would place ${where}\nThe code covers exactly these files: any further edit cancels it, and request_delivery then gives a new one. Call waiting_for_ted now.`;
  }
  /** Batches: the code issued while Ted was away, once the comparison is open for him. */
  showHeldCode(): string {
    const p = this.s.pending!; p.held = false; this.save(); record('deliveries.jsonl', { session: this.s.name, event: 'code shown', code: p.code });
    return `${p.framing ? describeFraming(p.framing) : 'Framing: not measured.'}${this.approvalText(p.framing ? '' : 'x')}`;
  }
  /** Places the approved files. Refuses unless the code matches and nothing changed since it was issued. Never overwrites. */
  async deliver(code: string): Promise<string> {
    this.finished();
    const p = this.s.pending, t = this.s.target;
    if (!t) throw new Problem('This session has nowhere to deliver to (not started with start.ts). Nothing was delivered.');
    if (!p) throw new Problem('There is no approval code to deliver: call request_delivery first. Nothing was delivered.');
    if (p.held) throw new Problem('Ted has not been shown this picture yet, so it cannot be approved. Call batch_next with ted_is_here true when he is back. Nothing was delivered.');
    if (code.trim().toUpperCase() !== p.code) throw new Problem(`That is not the current approval code. Nothing was delivered.`);
    const changed: string[] = [];
    if (!existsSync(p.jpg) || sha(p.jpg) !== p.jpgSha) changed.push('the JPEG');
    if (p.psd && (!existsSync(p.psd) || sha(p.psd) !== p.psdSha)) changed.push('the PSD');
    if (this.s.rev !== p.rev) changed.push('the Camera Raw settings');
    if ((this.s.ps?.state ?? null) !== p.psState) changed.push('the Photoshop document');
    if (changed.length) { this.s.pending = null; this.save(); throw new Problem(`${changed.join(', ')} changed after the approval code was issued, so the code is cancelled and nothing was delivered. Call request_delivery for a new code.`); }
    this.noEarlierWaiting();
    const orig = this.checkOriginals();
    if (orig.some((l) => /PROBLEM/.test(l))) throw new Problem(`Nothing was delivered: ${orig.join(' ')}`);
    const R = roots();
    if (t.kind === 'photo' && t.assetId) { // the Edit Queue must still pair this working name with the same photo
      const mf = R.manifest;
      const entries = existsSync(mf) ? (JSON.parse(readFileSync(mf, 'utf-8')).entries ?? []) as Array<{ sourceAssetId: string; exportedFilename?: string; originalFilename: string }> : [];
      const e = entries.filter((x) => (x.exportedFilename ?? x.originalFilename).toLowerCase() === (t.preparedName ?? '').toLowerCase());
      if (e.length !== 1 || e[0]!.sourceAssetId !== t.assetId) throw new Problem(`Nothing was delivered: the Edit Queue ${e.length ? `now pairs ${t.preparedName} with a different photo` : `no longer lists ${t.preparedName}`}${existsSync(mf) ? '' : ' (its manifest is missing: is the drive connected?)'}, so Import could not match the JPEG to this photo.`);
    }
    const placed: Placed[] = [], notes: string[] = [], at = new Date().toISOString();
    this.s.delivering = { code: p.code, at, placed }; this.save();
    const crashAfter = process.env.PB_TEST_CRASH_AFTER; // tests only: simulate the process dying after this many files
    const put = (f: Placed) => { placed.push(f); this.save(); if (crashAfter && placed.length === Number(crashAfter)) process.kill(process.pid, 'SIGKILL'); };
    const recDir = path.join(R.masters, t.kind === 'slide' ? 'Slides' : 'Digital Photos', t.kind === 'slide' ? this.s.stem : t.working, this.s.name);
    try {
      if (t.kind === 'slide') {
        if (!existsSync(t.batchDir)) throw new Error(`${t.batchDir} is not there (is the drive connected?)`);
        if (p.psd) put(place('master PSD', p.psd, t.batchDir, freeName(t.batchDir, names.slidePsd(this.s.stem))));
        put(place('finished JPEG', p.jpg, t.batchDir, freeName(t.batchDir, names.slideJpg(this.s.stem))));
        const x = replaceIfUnchanged('Camera Raw settings (working sidecar)', t.workXmp, t.workXmpSha, this.xml);
        if (x) put(x); else notes.push(`The working sidecar ${t.workXmp} was changed by something else since the session started, so PhotoBridge did not write to it; the settings are in the record only.`);
        mkdirSync(recDir, { recursive: true });
        put(placeText('Camera Raw settings', this.xml, recDir, `${this.s.stem}.xmp`));
      } else {
        if (!existsSync(R.returned)) throw new Error(`${R.returned} is not there (is the drive connected?)`);
        mkdirSync(recDir, { recursive: true });
        if (p.psd) put(place('master PSD', p.psd, recDir, `${t.working}-PhotoBridge.psd`));
        put(placeText('Camera Raw settings', this.xml, recDir, `${t.working}.xmp`));
        put(place('finished JPEG', p.jpg, R.returned, this.photoName(t.working))); // last: Import sees it only once the master is safe
      }
      const rec = { session: this.s.name, kind: t.kind, ...(this.s.startedFrom ? { startedFrom: this.s.startedFrom.kind === 'version' ? { version: this.s.startedFrom.display, sha: this.s.startedFrom.sha } : 'the untouched original' } : {}), ...(this.s.revision ? { revisionOf: { session: this.s.revision.of, deliveredAt: this.s.revision.deliveredAt, code: this.s.revision.code } } : {}), deliveredAt: at, approval: { code: p.code, issuedAt: p.at },
        original: { path: this.s.source, sha: this.s.sourceSha ?? this.s.startArwSha }, prepared: this.s.prepared ? { path: this.s.prepared, sha: this.s.preparedSha ?? this.s.sourceSha ?? this.s.startArwSha } : null,
        settingsRevision: { n: this.s.rev, label: this.s.revisions[this.s.rev]!.label }, framing: p.framing ?? null, files: placed, notes,
        generatedContent: (this.s.removals ?? []).map((r) => ({ what: `object removed with Adobe Generative Fill ("${r.name}")`, layer: r.layer, alternative: r.alternative, approvedBy: `code ${r.code}, ${r.keptAt}` })),
        protectedFilesAtDelivery: this.checkOriginals() };
      put(placeText('delivery record', JSON.stringify(rec, null, 1), recDir, 'record.json'));
    } catch (e) {
      record('deliveries.jsonl', { session: this.s.name, event: 'delivery failed', code: p.code, placed, error: (e as Error).message });
      if (!placed.length && !(e as Error & { leftBehind?: string }).leftBehind) { this.s.delivering = null; this.save(); } // nothing written: the code may be used again
      throw new Problem(`Delivery stopped: ${(e as Error).message}. ${placed.length ? `Already written, and left in place: ${placed.map((f) => `${f.role}: ${f.path}`).join('; ')}.` : 'Nothing was written, so the same code can be used again once the cause is fixed.'} Tell Ted exactly this.`);
    }
    this.s.delivered = { at, code: p.code, files: placed, record: path.join(recDir, 'record.json') }; this.s.pending = null; this.s.delivering = null; this.save();
    record('deliveries.jsonl', { session: this.s.name, event: 'delivered', code: p.code, files: placed });
    const closed = await this.closeDocument();
    const next = t.kind === 'slide' ? 'In Tedography, select the slide and use Use Finished Edit as Display… → Replace.' : `Nothing. Tedography imports the picture by itself within a few seconds. In this same turn, call check_import: it waits for the import and checks it. Don't ask Ted to import anything unless it says so.${t.replaces ? ' The import replaces the photo\'s display; the earlier one stays available in Display History.' : this.s.revision ? ' The import adds the revision as a photo of its own; the earlier edited version stays until Ted removes it.' : ''}`;
    return `Delivered (each file checked after writing):\n${placed.map((f) => `- ${f.role}: ${f.path}`).join('\n')}${p.framing ? `\n${describeFraming(p.framing)}\nInclude this framing in your delivery report to Ted, with your reason for any crop.` : ''}${notes.length ? `\nNote: ${notes.join(' ')}` : ''}${closed ? `\n${closed.trim()}` : ''}\nNext, for Ted: ${next}`;
  }
  // ---- Several pictures in one sitting (change B) ----
  /** Neither delivered, closed nor set aside: leaving it for another picture needs Ted's choice. */
  get unfinished() { return !this.s.delivered && !this.s.closed && !this.s.setAside; }
  /** Sets the session aside to finish later: the Photoshop document saved as it is (checked first, as before any edit), any
   *  approval code cancelled. Refused during DustMagic, an unresolved Photoshop step, or after an interrupted delivery.
   *  keepCode (batches): the picture is finished and waits for Ted, so its code is kept, held until he has been shown it. The PSD
   *  was saved when the code was issued and is not saved again, because the code covers exactly that file. */
  async setAside(reason: string, keepCode = false): Promise<string> {
    this.finished(); this.noOpenRemoval();
    if (this.s.setAside) return `This session was already set aside (${this.s.setAside.at}).`;
    if (this.s.hand) throw new Problem('Camera Raw is open for Ted. Ask him to click Done or Cancel in it, call adjust_in_camera_raw with step "finished", then set the session aside. Nothing was changed.');
    if (this.s.dustmagic) throw new Problem('DustMagic is open for this picture. When Ted has finished in DustMagic, call dustmagic_finish, then set the session aside. Nothing was changed.');
    if (this.g.outstanding && !(await this.g.reconcile())) throw new Blocked('A previous Photoshop step is still unresolved, so the document cannot be saved safely yet. Try again shortly. Nothing was changed.');
    const kept = keepCode ? this.s.pending : null;
    if (keepCode && (!kept || kept.rev !== this.s.rev || kept.psState !== (this.s.ps?.state ?? null) || (kept.psd && (!existsSync(kept.psd) || sha(kept.psd) !== kept.psdSha)))) throw new Problem('The picture is not prepared for approval as it is now: call request_delivery first. Nothing was changed.');
    let saved = '';
    const parked = !!this.s.ps?.parked; // never opened since it was put away, so there is nothing to save or close
    if (parked && !this.psdAsSaved()) throw new Problem(`The working PSD ${path.basename(this.s.ps!.path)} is not the file PhotoBridge saved: it has changed since. Nothing was changed; tell Ted (Claude Code needs to look at this).`);
    if (kept && parked) kept.held = true;
    else if (parked) saved = '';
    else if (kept) {
      if (this.s.phase === 'photoshop') { const { docId } = await this.currentDoc(); this.s.ps!.savedSha = kept.psdSha!; kept.kept = this.keepPicture(kept.at, (await this.g.probe(docId, 20)).doc!); }
      kept.held = true;
    } else if (this.s.phase === 'photoshop') {
      await this.currentDoc(); // the usual checks: open, not on an earlier history step, no hidden layers, no changes outside PhotoBridge
      const ps = this.s.ps!;
      await this.g.act('save PSD to set aside', `var d = docById(${ps.docId}); if (!d || docPath(d) !== ${q(ps.path)}) throw new Error('identity'); app.activeDocument = d;
        if (d.activeHistoryState.name !== ${q(ps.state)}) throw new Error('the document has changes made outside PhotoBridge'); live(); d.save(); return J(true);`, 120);
      ps.savedSha = sha(ps.path); saved = ` The working document ${path.basename(ps.path)} was saved.`;
    }
    const code = kept ? undefined : this.s.pending?.code;
    if (!kept) this.s.pending = null;
    this.s.setAside = { at: new Date().toISOString(), reason }; this.save();
    if (code) record('deliveries.jsonl', { session: this.s.name, event: 'code cancelled', code, reason: 'set aside' });
    record('sessions.jsonl', { session: this.s.name, event: 'set aside', reason, phase: this.s.phase, codeCancelled: code ?? null });
    if (!parked) saved += await this.closeDocument();
    return `Set aside: ${this.s.stem} (${this.s.phase === 'raw' ? 'RAW' : 'Photoshop'} phase, settings revision ${this.s.rev}).${saved}${code ? ` The approval code ${code} is cancelled; a new one is issued after resuming.` : ''} Resume it later with start_editing.`;
  }
  /** Makes a set-aside or unfinished session editable again. Photoshop phase: if the working document is no longer open, reopens
   *  the PSD, but only if it is exactly the file PhotoBridge saved; a copy Ted has open with unsaved changes is refused. */
  /** showOnly (batches): the finished picture is only to be shown for approval. The PSD is checked but stays closed; openParked() opens it if Ted wants a change. */
  async resume(showOnly = false): Promise<string> {
    this.finished();
    const notes: string[] = [];
    if (showOnly && this.keptPicture() && this.psdAsSaved() && !(await this.openInPhotoshop())) {
      this.s.ps!.parked = true;
      notes.push('Its working document is exactly as PhotoBridge saved it. It is not open in Photoshop: PhotoBridge opens it by itself (about 15 seconds) if you make a change.');
    } else if (this.s.phase === 'photoshop') await this.reopen(notes);
    if (this.onDelivered && !this.s.ps!.parked && !existsSync(this.p('before', 'photoshop-start.tif'))) // a revision opened for the first time: the delivered version, to compare with
      await this.exportFrom(this.s.ps!.docId, [{ path: this.p('before', 'photoshop-start.tif'), format: 'tif8' }]);
    const was = this.s.setAside; this.s.setAside = null; this.save();
    record('sessions.jsonl', { session: this.s.name, event: 'resumed', wasSetAside: !!was, phase: this.s.phase, ...(this.s.ps?.parked ? { parked: true } : {}) });
    return `Resumed: ${this.s.stem}, ${this.s.phase === 'raw' ? 'RAW' : 'Photoshop'} phase, settings revision ${this.s.rev} (${this.s.revisions[this.s.rev]!.label}).${was ? ` It was set aside ${was.at}${was.reason ? ` ("${was.reason}")` : ''}.` : ''} ${notes.join(' ')}${this.s.pending && !this.s.pending.held ? '' : ' No approval code is outstanding: call request_delivery when Ted is happy.'}`.trim();
  }
  /** The full-size picture of the finished document, for showing it later without Photoshop: only if it was exported after the code was issued, so from exactly this state. */
  private keepPicture(since: string, d: DocState) {
    const f = this.p('before', 'current.tif');
    return existsSync(f) && statSync(f).mtimeMs >= Date.parse(since) ? { after: f, afterSha: sha(f), layers: d.layers, channels: d.channels } : null;
  }
  /** That picture, if the approval code still covers the document and the file is unchanged. */
  keptPicture(): string | null {
    const p = this.s.pending, k = p?.kept, ps = this.s.ps;
    return k && ps && this.s.phase === 'photoshop' && !this.s.removal && p.rev === this.s.rev && p.psState === ps.state && p.psd === ps.path && p.psdSha === ps.savedSha && existsSync(k.after) && sha(k.after) === k.afterSha ? k.after : null;
  }
  private psdAsSaved() { const ps = this.s.ps!; return !!ps.savedSha && existsSync(ps.path) && sha(ps.path) === ps.savedSha; }
  /** Whether the working PSD is open in Photoshop (Ted may have opened it himself). Never starts Photoshop. */
  private async openInPhotoshop(): Promise<boolean> {
    if ((await run('/usr/bin/pgrep', ['-f', `${APP}/Contents/MacOS/`])).code !== 0) return false;
    return this.g.read<boolean>(`var f = false; for (var i = 0; i < app.documents.length; i++) if (docPath(app.documents[i]) === ${q(this.s.ps!.path)}) f = true; return J(f);`, 30);
  }
  /** Opens a document that resume() left closed. Every step that needs it calls this first. */
  async openParked(): Promise<string> {
    if (!this.s.ps?.parked) return '';
    const notes: string[] = []; await this.reopen(notes); this.s.ps.parked = false; this.save();
    record('sessions.jsonl', { session: this.s.name, event: 'opened in Photoshop' });
    return notes.join(' ');
  }
  /** Reopens the PSD, but only if it is exactly the file PhotoBridge saved. */
  private async reopen(notes: string[]): Promise<void> {
    const ps = this.s.ps!;
    const p = ps.parked ? { doc: null as DocState | null } : await this.g.probe(ps.docId, 20);
    if (p.doc && p.doc.path === ps.path) notes.push('Its working document is still open in Photoshop.');
    else {
      if (!existsSync(ps.path)) throw new Problem(`The working PSD ${ps.path} is missing, so the session cannot be resumed. Nothing was changed; tell Ted (Claude Code needs to look at this).`);
      const h = sha(ps.path);
      if (ps.savedSha && h !== ps.savedSha) throw new Problem(`The working PSD ${path.basename(ps.path)} is not the file PhotoBridge saved when the session was set aside: it has changed since. Nothing was opened; tell Ted (Claude Code needs to look at this).`);
      const r = await this.g.open<{ id: number; state: string; index: number; path: string; opened: boolean; unsaved: boolean }>('reopen working PSD', `var d = null; for (var i = 0; i < app.documents.length; i++) if (docPath(app.documents[i]) === ${q(ps.path)}) d = app.documents[i];
        var opened = false; if (!d) { live(); d = pbOpen(File(${q(ps.path)})); opened = true; }
        return J({id: d.id, state: d.activeHistoryState.name, index: d.historyStates.length - 1, path: docPath(d), opened: opened, unsaved: !d.saved});`, 120);
      if (r.path !== ps.path) throw new Problem(`Photoshop opened a different file (${r.path}). Nothing more was done; tell Ted.`);
      if (r.unsaved) throw new Problem(`The working PSD is open in Photoshop with unsaved changes that PhotoBridge did not make. Ask Ted what he changed: he can save or revert them, then try again. Nothing was changed.`);
      ps.docId = r.id; ps.state = r.state; ps.index = r.index;
      if (this.s.pending?.held || (this.s.pending && ps.parked)) { if (this.s.pending.psdSha === h) this.s.pending.psState = r.state; else this.s.pending = null; } // the same file, reopened: its history starts again
      const rem = this.s.removal; // Photoshop or the document was closed meanwhile: is an unsettled removal still in it?
      if (rem) { const has = (await this.g.probe(r.id, 20)).doc!.layers.includes(rem.layer); if (!has || rem.phase !== 'review') { if (has) await this.dropRemovalLayer(rem); this.s.removal = null; notes.push(`The removal "${rem.name}" was not finished when the document was closed, so it is gone; the picture is as it was before it. Propose it again if Ted still wants it.`); record('generative.jsonl', { session: this.s.name, event: 'lost when the document was closed', name: rem.name }); } }
      notes.push(`${r.opened ? 'Reopened' : 'Found'} its working document ${path.basename(ps.path)} in Photoshop${ps.savedSha ? ', exactly as PhotoBridge saved it' : '. PhotoBridge has no fingerprint from setting it aside, so check the preview with Ted before continuing'}. Photoshop's history starts again from here, so undo cannot go back past this point.`);
    }
  }

  /** Closes PhotoBridge's own document in Photoshop when this picture is finished or set aside (Ted's wish, 23 Dec 2026). Only the
   *  document whose file is this session's working PSD (or, in the RAW phase, its rendered copy), and only if it is exactly as
   *  PhotoBridge left it: anything Ted did in it stays open for him. save: save the PSD first, so cancelling loses nothing.
   *  Never throws, and never starts Photoshop: what it could not do is said, and the step it belongs to stands. */
  async closeDocument(save = false): Promise<string> {
    const ps = this.s.ps, file = ps?.path ?? (this.s.render ? this.s.arw : null), name = file ? path.basename(file) : '';
    if (!file || this.g.outstanding) return '';
    const left = (why: string) => { record('fixes.jsonl', { session: this.s.name, event: 'document left open', file: name, why }); return ` ${name} is still open in Photoshop because ${why}. Tell Ted; he can close it himself.`; };
    try {
      if ((await run('/usr/bin/pgrep', ['-f', `${APP}/Contents/MacOS/`])).code !== 0) return '';
      if (ps && !ps.parked) await this.settleVisibility();
      const r = await this.g.act<{ found: boolean; closed?: boolean; why?: string }>('close working document', `var was = null; try { was = app.activeDocument; } catch(e) {}
        var d = null; for (var i = 0; i < app.documents.length; i++) if (docPath(app.documents[i]) === ${q(file)}) d = app.documents[i];
        if (!d) return J({found: false});
        var mine = !was || was.id === d.id, st = docState(d), why = null, back = function(gone){ try { if (mine === false) app.activeDocument = was; else if (gone && app.documents.length) app.activeDocument = app.documents[app.documents.length - 1]; } catch(e) {} };
        ${ps ? `if (st.state !== ${q(ps.state)}${ps.index !== undefined ? ` || st.stateIndex !== ${ps.index}` : ''}) why = 'it was changed outside PhotoBridge'; else if (st.hidden.length) why = 'layers are hidden in it (' + st.hidden.join(', ') + ')';` : `if (!d.saved) why = 'it was changed outside PhotoBridge';`}
        if (why) { back(); return J({found: true, closed: false, why: why}); }
        live(); ${ps && save ? 'if (!d.saved) d.save();' : ''} d.close(SaveOptions.DONOTSAVECHANGES); back(true); return J({found: true, closed: true});`, 60);
      if (!r.found) return '';
      if (!r.closed) return left(r.why!);
      if (!ps) { this.s.render = null; this.save(); }
      record('fixes.jsonl', { session: this.s.name, event: 'document closed', file: name });
      return ` PhotoBridge has closed ${name} in Photoshop.`;
    } catch (e) { return left(`PhotoBridge could not close it (${(e as Error).message.slice(0, 160)})`); }
  }

  /** Ends the session with nothing delivered: no edit was needed, or Ted cancelled. */
  closeWithoutDelivery(outcome: 'no_edit' | 'cancelled', reason: string): string {
    this.finished(); this.noOpenRemoval();
    this.s.pending = null; this.s.closed = { at: new Date().toISOString(), outcome, reason }; this.save();
    record('deliveries.jsonl', { session: this.s.name, event: 'closed', outcome, reason });
    return `Closed (${outcome === 'no_edit' ? 'no editing needed' : 'cancelled'}). Nothing was delivered, and Tedography is unchanged.`;
  }

  status() {
    const calls = rows('calls.jsonl').filter((r) => r.session === this.s.name);
    const manual = rows('manual.jsonl').filter((r) => r.session === this.s.name);
    const first = calls[0]?.at;
    return {
      session: this.s.name, picture: this.s.stem, kind: this.s.kind ?? 'slide', phase: this.s.phase,
      state: this.s.delivered ? `delivered ${this.s.delivered.at} (code ${this.s.delivered.code}); check_import after Ted imports or replaces${this.s.tidied ? '; working files cleared' : ''}` : this.s.closed ? `closed (${this.s.closed.outcome})` : this.s.delivering ? 'INTERRUPTED DELIVERY: tell Ted; Claude Code checks it' : this.s.setAside ? `set aside ${this.s.setAside.at}: resume with start_editing` : this.s.pending ? this.s.pending.held ? 'prepared for approval; Ted has not seen it yet' : `approval code ${this.s.pending.code} outstanding` : 'editing',
      ...(this.s.startedFrom ? { started_from: this.s.startedFrom.kind === 'version' ? `an earlier version Ted chose (${path.basename(this.s.startedFrom.display)}), not the NEF` : 'the untouched NEF, again' } : {}),
      ...(this.s.revision ? { revision_of: `the version delivered ${this.s.revision.deliveredAt} (code ${this.s.revision.code})` } : {}),
      ...(this.s.note ? { teds_note: this.s.note } : {}),
      ...(notesFor(this.s.name).length ? { notes_from_claude_code: notesFor(this.s.name).map((n) => `${n.at}: ${n.text}`) } : {}),
      raw: { revision: this.s.rev, last_change: this.s.revisions[this.s.rev]!.label, ...this.settings() },
      photoshop: this.s.ps ? { file: path.basename(this.s.ps.path), last_step: this.s.ps.state.replace(/^PB \S+ /, '') } : null,
      ...(this.s.removal ? { object_removal: `"${this.s.removal.name}": ${this.s.removal.phase === 'proposed' ? 'proposed, nothing sent' : this.s.removal.phase === 'generating' ? 'generating: call remove_object step result' : `waiting for Ted to keep or discard (alternative ${this.s.removal.shown} of ${this.s.removal.alternatives.length} shown)`}` } : {}),
      ...(this.s.removals?.length ? { generated_content: this.s.removals.map((r) => r.name) } : {}),
      ...(this.s.hand ? { camera_raw: `open for Ted since ${this.s.hand.at}: when he is finished, call adjust_in_camera_raw with step "finished"` } : {}),
      dustmagic: this.s.dustmagic ? `open since ${Math.round((Date.now() - this.s.dustmagic.startedAt) / 1000)} s (${this.s.dustmagic.mode})` : 'not open',
      edit_safeguard: this.g.outstanding ? `BLOCKED: the outcome of "${this.g.outstanding.label}" is not yet established` : 'clear',
      metrics: { tool_calls: calls.length, elapsed_min: first ? Math.round((Date.now() - Date.parse(first)) / 6000) / 10 : 0, previews: this.s.counters.previews, manual_operations_logged: manual.length }
    };
  }
}
export { Blocked, Busy, Refused };
