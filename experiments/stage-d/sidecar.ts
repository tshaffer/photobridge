// Camera Raw sidecar editing for Stage D. The sidecar text stays the source of truth: attributes are replaced or
// inserted in place, so anything Ted adds in Camera Raw (an AI mask, for example) is never dropped.

/** The captured picture's size before orientation: 6000 × 4000 for the slide scans (SlideScan's crop math); a photo's own size otherwise. Set per session. */
export const SLIDE_FRAME = { width: 6000, height: 4000 };
export let FRAME = { ...SLIDE_FRAME };
/** Quarter turns clockwise that Camera Raw adds by itself, on top of the sidecar's orientation: old NEFs rotated in Nikon's software
 *  keep the turn only in Nikon's private data (found 2026-12-25). Crops still count in the unturned frame. A Crop's orientation is
 *  always the one displayed; readCrop and writeCrop translate, so nothing else needs to know. */
let HIDDEN = 0;
export function setFrame(f: { width: number; height: number }, hiddenTurns = 0) { FRAME = { width: f.width, height: f.height }; HIDDEN = ((hiddenTurns % 4) + 4) % 4; }
const turned = (o: number, quarters: number) => { for (let i = 0; i < ((quarters % 4) + 4) % 4; i++) o = CW[o] ?? o; return o; };

export interface Slider { key: string; min: number; max: number; dp: number; signed: boolean; what: string }
export const SLIDERS: Record<string, Slider> = {
  exposure: { key: 'Exposure2012', min: -5, max: 5, dp: 2, signed: true, what: 'stops' },
  contrast: { key: 'Contrast2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  highlights: { key: 'Highlights2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  shadows: { key: 'Shadows2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  whites: { key: 'Whites2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  blacks: { key: 'Blacks2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  temperature: { key: 'Temperature', min: 2000, max: 50000, dp: 0, signed: false, what: 'kelvin; RAW files only (slides and NEF photos)' },
  // Camera Raw has no kelvin white balance for HEIC, JPEG and TIFF: relative warmth and tint instead (-100 to +100).
  warmth: { key: 'IncrementalTemperature', min: -100, max: 100, dp: 0, signed: true, what: 'relative white balance; HEIC, JPEG and TIFF photos, instead of temperature' },
  tint: { key: 'Tint', min: -150, max: 150, dp: 0, signed: true, what: '(HEIC, JPEG and TIFF photos: -100 to +100)' },
  texture: { key: 'Texture', min: -100, max: 100, dp: 0, signed: true, what: '' },
  clarity: { key: 'Clarity2012', min: -100, max: 100, dp: 0, signed: true, what: '' },
  dehaze: { key: 'Dehaze', min: -100, max: 100, dp: 0, signed: true, what: '' },
  vibrance: { key: 'Vibrance', min: -100, max: 100, dp: 0, signed: true, what: '' },
  saturation: { key: 'Saturation', min: -100, max: 100, dp: 0, signed: true, what: '' },
  sharpening: { key: 'Sharpness', min: 0, max: 150, dp: 0, signed: false, what: '' },
  noise_reduction: { key: 'LuminanceSmoothing', min: 0, max: 100, dp: 0, signed: false, what: '' },
  color_noise_reduction: { key: 'ColorNoiseReduction', min: 0, max: 100, dp: 0, signed: false, what: '' }
};
export const fmt = (s: Slider, v: number) => { const t = v.toFixed(s.dp); return s.signed && v > 0 ? `+${t}` : t; };

const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&');
/** The end of the first rdf:Description start tag (index of its '>' or '/>'). */
function startTagEnd(xml: string): number {
  const i = xml.indexOf('<rdf:Description'); if (i < 0) throw new Error('sidecar has no rdf:Description');
  let quote = false;
  for (let j = i; j < xml.length; j++) { const ch = xml[j]; if (ch === '"') quote = !quote; else if (!quote && ch === '>') return xml[j - 1] === '/' ? j - 1 : j; }
  throw new Error('sidecar start tag not closed');
}
export function getA(xml: string, k: string): string | null {
  const head = xml.slice(0, startTagEnd(xml));
  const m = head.match(new RegExp(`\\s${esc(k)}="([^"]*)"`));
  if (m) return m[1]!;
  const e = xml.match(new RegExp(`<${esc(k)}>([^<]*)</${esc(k)}>`));
  return e ? e[1]! : null;
}
export function setA(xml: string, k: string, v: string): string {
  const end = startTagEnd(xml), head = xml.slice(0, end), rest = xml.slice(end);
  const re = new RegExp(`(\\s${esc(k)}=")[^"]*(")`);
  if (re.test(head)) return head.replace(re, `$1${v}$2`) + rest;
  if (new RegExp(`<${esc(k)}>`).test(xml)) return xml.replace(new RegExp(`<${esc(k)}>[^<]*</${esc(k)}>`), `<${k}>${v}</${k}>`);
  return `${head}\n   ${k}="${v}"${rest}`;
}
/** The sidecar's own top-level attribute only, never an element of the same name nested elsewhere (the Adobe Color look carries its
 *  own <crs:ProcessVersion>, which is not the picture's process version). */
export function getTop(xml: string, k: string): string | null {
  const m = xml.slice(0, startTagEnd(xml)).match(new RegExp(`\\s${esc(k)}="([^"]*)"`));
  return m ? m[1]! : null;
}
export function setTop(xml: string, k: string, v: string): string {
  const end = startTagEnd(xml), head = xml.slice(0, end), rest = xml.slice(end), re = new RegExp(`(\\s${esc(k)}=")[^"]*(")`);
  return re.test(head) ? head.replace(re, `$1${v}$2`) + rest : `${head}\n   ${k}="${v}"${rest}`;
}
/** A value Camera Raw reports for the picture, ignoring any copy nested in a look's parameters. */
export function effectiveValue(xmp: string, k: string): string | null {
  const x = xmp.replace(/<crs:Look\b[\s\S]*?<\/crs:Look>/g, '');
  const m = x.match(new RegExp(`<${esc(k)}>([^<]*)</${esc(k)}>`)) ?? x.match(new RegExp(`${esc(k)}="([^"]*)"`));
  return m ? m[1]! : null;
}
export function delA(xml: string, k: string): string {
  const end = startTagEnd(xml);
  return xml.slice(0, end).replace(new RegExp(`\\s+${esc(k)}="[^"]*"`), '') + xml.slice(end);
}

/** Camera Raw's default look for RAW files, as Camera Raw 19.1 itself writes it. An untouched RAW gets it automatically; once the
 *  sidecar has a process version, Camera Raw leaves it out unless the sidecar names it. */
const ADOBE_COLOR = `   <crs:Look rdf:parseType="Resource">
      <crs:Name>Adobe Color</crs:Name>
      <crs:Amount>1</crs:Amount>
      <crs:Group>
         <rdf:Alt>
            <rdf:li xml:lang="x-default">Profiles</rdf:li>
         </rdf:Alt>
      </crs:Group>
      <crs:UUID>B952C231111CD8E0ECCF14B86BAA7077</crs:UUID>
      <crs:SupportsAmount>false</crs:SupportsAmount>
      <crs:SupportsMonochrome>false</crs:SupportsMonochrome>
      <crs:SupportsOutputReferred>false</crs:SupportsOutputReferred>
      <crs:Copyright>© 2018 Adobe Systems, Inc.</crs:Copyright>
      <crs:Parameters rdf:parseType="Resource">
         <crs:Version>19.1</crs:Version>
         <crs:ProcessVersion>15.4</crs:ProcessVersion>
         <crs:ConvertToGrayscale>False</crs:ConvertToGrayscale>
         <crs:ToneCurvePV2012>
            <rdf:Seq>
               <rdf:li>0, 0</rdf:li>
               <rdf:li>22, 16</rdf:li>
               <rdf:li>40, 35</rdf:li>
               <rdf:li>127, 127</rdf:li>
               <rdf:li>224, 230</rdf:li>
               <rdf:li>240, 246</rdf:li>
               <rdf:li>255, 255</rdf:li>
            </rdf:Seq>
         </crs:ToneCurvePV2012>
         <crs:ToneCurvePV2012Red>
            <rdf:Seq>
               <rdf:li>0, 0</rdf:li>
               <rdf:li>255, 255</rdf:li>
            </rdf:Seq>
         </crs:ToneCurvePV2012Red>
         <crs:ToneCurvePV2012Green>
            <rdf:Seq>
               <rdf:li>0, 0</rdf:li>
               <rdf:li>255, 255</rdf:li>
            </rdf:Seq>
         </crs:ToneCurvePV2012Green>
         <crs:ToneCurvePV2012Blue>
            <rdf:Seq>
               <rdf:li>0, 0</rdf:li>
               <rdf:li>255, 255</rdf:li>
            </rdf:Seq>
         </crs:ToneCurvePV2012Blue>
         <crs:CameraProfile>Adobe Standard</crs:CameraProfile>
         <crs:LookTable>E1095149FDB39D7A057BAB208837E2E1</crs:LookTable>
      </crs:Parameters>
   </crs:Look>`;
/** Adds the Adobe Color look, unless the sidecar already chooses a look or a camera profile of its own. */
export function keepAdobeColor(xml: string): string {
  if (/crs:(Look|CameraProfile)\b/.test(xml)) return xml;
  const end = startTagEnd(xml);
  return xml[end] === '/' ? `${xml.slice(0, end)}>\n${ADOBE_COLOR}\n  </rdf:Description>${xml.slice(end + 2)}` : `${xml.slice(0, end + 1)}\n${ADOBE_COLOR}${xml.slice(end + 1)}`;
}

/** Camera Raw's own lens profile, chosen from the lens the file names, with its color-fringe correction. */
export function setLens(xml: string, on: boolean): string {
  if (!on) return ['LensProfileEnable', 'LensProfileSetup', 'AutoLateralCA'].reduce((x, k) => delA(x, `crs:${k}`), xml);
  return setA(setA(setA(xml, 'crs:LensProfileEnable', '1'), 'crs:LensProfileSetup', 'LensDefaults'), 'crs:AutoLateralCA', '1');
}

/** AI masks (Mask/Image) that need the .acr file; other masks, for information. */
export function masksIn(xml: string): { ai: number; other: number } {
  const ai = (xml.match(/crs:What="Mask\/Image"/g) ?? []).length;
  const all = (xml.match(/crs:What="Mask\/[A-Za-z]+"/g) ?? []).length;
  return { ai, other: all - ai };
}

// ---- Geometry -----------------------------------------------------------------------------------------
export interface Crop { orientation: number; left: number; top: number; right: number; bottom: number; angle: number }
/** defaultOrientation: the file's own orientation, used until the sidecar sets one. */
export function readCrop(xml: string, defaultOrientation = 1): Crop {
  const n = (k: string, d: number) => { const v = getA(xml, k); return v === null ? d : Number(v); };
  return { orientation: turned(n('tiff:Orientation', defaultOrientation), HIDDEN), left: n('crs:CropLeft', 0), top: n('crs:CropTop', 0), right: n('crs:CropRight', 1), bottom: n('crs:CropBottom', 1), angle: n('crs:CropAngle', 0) };
}
export function writeCrop(xml: string, c: Crop): string {
  const f = (v: number) => (Math.round(v * 1e6) / 1e6).toFixed(6);
  let x = setA(xml, 'tiff:Orientation', String(turned(c.orientation, -HIDDEN)));
  x = setA(x, 'crs:HasCrop', 'True');
  for (const [k, v] of [['CropTop', c.top], ['CropLeft', c.left], ['CropBottom', c.bottom], ['CropRight', c.right], ['CropAngle', c.angle]] as const) x = setA(x, `crs:${k}`, f(v));
  return x;
}
interface Rect { tl: { x: number; y: number }; w: number; h: number; t: number }
function toRect(c: Crop): Rect {
  const t = (c.angle * Math.PI) / 180, dx = (c.right - c.left) * FRAME.width, dy = (c.bottom - c.top) * FRAME.height;
  return { tl: { x: c.left * FRAME.width, y: c.top * FRAME.height }, w: dx * Math.cos(t) + dy * Math.sin(t), h: -dx * Math.sin(t) + dy * Math.cos(t), t };
}
function fromRect(r: Rect, orientation: number): Crop {
  const e1 = { x: Math.cos(r.t), y: Math.sin(r.t) }, e2 = { x: -Math.sin(r.t), y: Math.cos(r.t) };
  const br = { x: r.tl.x + e1.x * r.w + e2.x * r.h, y: r.tl.y + e1.y * r.w + e2.y * r.h };
  // Camera Raw ignores the whole crop if a value is even slightly outside 0 to 1.
  const in01 = (v: number) => Math.min(1, Math.max(0, v));
  return { orientation, left: in01(r.tl.x / FRAME.width), top: in01(r.tl.y / FRAME.height), right: in01(br.x / FRAME.width), bottom: in01(br.y / FRAME.height), angle: (r.t * 180) / Math.PI };
}
function corners(r: Rect) {
  const e1 = { x: Math.cos(r.t), y: Math.sin(r.t) }, e2 = { x: -Math.sin(r.t), y: Math.cos(r.t) };
  return [r.tl, { x: r.tl.x + e1.x * r.w, y: r.tl.y + e1.y * r.w }, { x: r.tl.x + e1.x * r.w + e2.x * r.h, y: r.tl.y + e1.y * r.w + e2.y * r.h }, { x: r.tl.x + e2.x * r.h, y: r.tl.y + e2.y * r.h }];
}
const inside = (r: Rect, slack = 0.5) => corners(r).every((p) => p.x >= -slack && p.y >= -slack && p.x <= FRAME.width + slack && p.y <= FRAME.height + slack);
/** Which capture-rectangle edge appears as each displayed edge (the crop lives in capture terms; EXIF orientations 1-8). */
const EDGES: Record<number, Record<'left' | 'top' | 'right' | 'bottom', 'left' | 'top' | 'right' | 'bottom'>> = {
  1: { left: 'left', top: 'top', right: 'right', bottom: 'bottom' },
  6: { left: 'bottom', top: 'left', right: 'top', bottom: 'right' },   // turned 90° clockwise for display
  3: { left: 'right', top: 'bottom', right: 'left', bottom: 'top' },
  8: { left: 'top', top: 'right', right: 'bottom', bottom: 'left' },   // turned 90° counter-clockwise for display
  // Mirrored (the slide was scanned from the other side):
  2: { left: 'right', top: 'top', right: 'left', bottom: 'bottom' },   // flipped left to right
  4: { left: 'left', top: 'bottom', right: 'right', bottom: 'top' },   // flipped top to bottom
  5: { left: 'top', top: 'left', right: 'bottom', bottom: 'right' },   // transposed
  7: { left: 'bottom', top: 'right', right: 'top', bottom: 'left' }    // transversed
};
const MIRRORED = new Set([2, 4, 5, 7]);
/** A quarter turn clockwise for display: the unmirrored and mirrored orientations each form a cycle. */
const CW: Record<number, number> = { 1: 6, 6: 3, 3: 8, 8: 1, 2: 7, 7: 4, 4: 5, 5: 2 };
const SIDEWAYS = new Set([5, 6, 7, 8]);
export function displayedSize(c: Crop) { const r = toRect(c); return SIDEWAYS.has(c.orientation) ? { width: r.h, height: r.w } : { width: r.w, height: r.h }; }

/** Where the current crop lies in the original framing as displayed: its four corners, as fractions (x from the left, y from the
 *  top; outside 0 to 1 if the crop was widened), and its area as a share of the original's. Null if the framing hasn't changed. */
export function framing(original: Crop, current: Crop): { corners: Array<{ x: number; y: number }>; share: number } | null {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
  if (original.orientation === current.orientation && near(original.left, current.left) && near(original.top, current.top) && near(original.right, current.right) && near(original.bottom, current.bottom) && Math.abs(original.angle - current.angle) < 1e-3) return null;
  const o = toRect(original), c = toRect(current), edges = EDGES[original.orientation]!;
  const at = (edge: 'left' | 'top' | 'right' | 'bottom', u: number, v: number) => ({ left: u, right: 1 - u, top: v, bottom: 1 - v })[edge];
  return { share: (c.w * c.h) / (o.w * o.h), corners: corners(c).map((p) => {
    const dx = p.x - o.tl.x, dy = p.y - o.tl.y, u = (dx * Math.cos(o.t) + dy * Math.sin(o.t)) / o.w, v = (-dx * Math.sin(o.t) + dy * Math.cos(o.t)) / o.h;
    return { x: at(edges.left, u, v), y: at(edges.top, u, v) }; }) };
}

/**
 * A geometry change, in display terms: rotate a quarter turn, straighten by a number of degrees (positive turns the
 * picture clockwise), and move edges inward (positive) or outward (negative) by a percentage of the displayed size.
 */
export function changeGeometry(c: Crop, g: { rotate?: 'cw' | 'ccw' | null; straighten?: number; insets?: Partial<Record<'left' | 'top' | 'right' | 'bottom', number>> }): { crop: Crop; notes: string[] } {
  if (!EDGES[c.orientation]) throw new Error(`orientation ${c.orientation} is not a valid orientation`);
  const notes: string[] = [];
  let r = toRect(c), o = c.orientation;
  if (g.insets) {
    const disp = displayedSize(c);
    for (const [edge, pct] of Object.entries(g.insets) as Array<['left' | 'top' | 'right' | 'bottom', number]>) {
      if (!pct) continue;
      const px = Math.round((pct / 100) * (edge === 'left' || edge === 'right' ? disp.width : disp.height)); // whole pixels: the kept part is sampled as before
      const ce = EDGES[o]![edge];
      const e1 = { x: Math.cos(r.t), y: Math.sin(r.t) }, e2 = { x: -Math.sin(r.t), y: Math.cos(r.t) };
      if (ce === 'top') r = { ...r, tl: { x: r.tl.x + e2.x * px, y: r.tl.y + e2.y * px }, h: r.h - px };
      if (ce === 'bottom') r = { ...r, h: r.h - px };
      if (ce === 'left') r = { ...r, tl: { x: r.tl.x + e1.x * px, y: r.tl.y + e1.y * px }, w: r.w - px };
      if (ce === 'right') r = { ...r, w: r.w - px };
    }
    if (r.w < 200 || r.h < 200) throw new Error('that crop leaves less than 200 px');
    if (!inside(r)) throw new Error('that crop extends past the captured picture; use a smaller outward move');
  }
  if (g.straighten) {
    // Turning the picture clockwise for display means turning the crop counter-clockwise over it in capture terms
    // for every unmirrored orientation; a mirror reverses the direction.
    const ctr = corners(r).reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 });
    const t = r.t - ((MIRRORED.has(o) ? -1 : 1) * g.straighten * Math.PI) / 180;
    const place = (w: number, h: number): Rect => {
      const e1 = { x: Math.cos(t), y: Math.sin(t) }, e2 = { x: -Math.sin(t), y: Math.cos(t) };
      return { tl: { x: ctr.x - (e1.x * w) / 2 - (e2.x * h) / 2, y: ctr.y - (e1.y * w) / 2 - (e2.y * h) / 2 }, w, h, t };
    };
    let s = 1, nr = place(r.w, r.h);
    while (!inside(nr, 1e-6) && s > 0.5) { s -= 0.002; nr = place(r.w * s, r.h * s); }
    if (!inside(nr, 1e-6)) throw new Error('that straightening would need to shrink the crop by more than half');
    if (s < 1) notes.push(`To stay inside the captured picture the crop was reduced to ${(s * 100).toFixed(1)}% of its size (same proportions, same centre).`);
    r = nr;
  }
  // Unrotated: put the edges on whole pixels, so that cropping keeps the original pixels instead of resampling them.
  if (Math.abs(r.t) < 1e-6) { const x0 = Math.round(r.tl.x), y0 = Math.round(r.tl.y); r = { tl: { x: x0, y: y0 }, w: Math.round(r.tl.x + r.w) - x0, h: Math.round(r.tl.y + r.h) - y0, t: 0 }; }
  if (g.rotate) o = g.rotate === 'cw' ? CW[o]! : Number(Object.keys(CW).find((k) => CW[Number(k)] === o));
  return { crop: fromRect(r, o), notes };
}
