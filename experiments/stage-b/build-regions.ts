// E2b: cuts the regions listed in private/regions.json from copies in memory, adds any listed test defects,
// and saves each at native size and 2x. Originals are only read. Run: pnpm regions
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { DIR, readJson } from './store.ts';
import { saveViews } from './views.ts';

type Box = [number, number, number, number];
interface Added { type: string; box: Box; amount?: number; from?: [number, number] }
interface Expected { defect: string; box: Box; origin: 'scan or film' | 'editing or restoration'; severity: string; correct_it: string }
interface Region { name: string; photo: string; left: number; top: number; width: number; height: number; add?: Added[]; expected: Expected[]; notes?: string }

const spec = readJson<{ root: string; regions: Region[] }>('regions.json', { root: '', regions: [] });
const rgb = (b: Buffer, w: number, h: number) => sharp(b, { raw: { width: w, height: h, channels: 3 } });
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
// Seeded, so building twice gives the same pixels.
function random(seed: string) { let s = createHash('sha256').update(seed).digest().readUInt32LE(0); return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

async function addDefect(px: Buffer, w: number, h: number, a: Added, seed: string): Promise<Buffer> {
  const r = random(seed), n = a.amount ?? 1;
  let changed: Buffer = Buffer.from(px);
  const each = (f: (c: [number, number, number], x: number, y: number) => [number, number, number]) => { for (let i = 0; i < w * h; i++) { const c = f([px[i * 3]!, px[i * 3 + 1]!, px[i * 3 + 2]!], i % w, Math.floor(i / w)); for (let k = 0; k < 3; k++) changed[i * 3 + k] = clamp(c[k]!); } };
  const field = async (cell: number) => sharp(Buffer.from(Array.from({ length: Math.ceil(w / cell) * Math.ceil(h / cell) }, () => Math.floor(r() * 256))), { raw: { width: Math.ceil(w / cell), height: Math.ceil(h / cell), channels: 1 } }).resize(w, h, { kernel: 'cubic', fit: 'fill' }).extractChannel(0).raw().toBuffer();
  switch (a.type) {
    case 'smooth': changed = await rgb(px, w, h).median(Math.round(5 * n)).blur(2.5 * n).raw().toBuffer(); break;
    case 'sharpen': changed = await rgb(px, w, h).sharpen({ sigma: 2.2, m1: 4 * n, m2: 9 * n, x1: 1, y2: 60, y3: 60 }).raw().toBuffer(); break;
    case 'motion': { const k = Math.round(21 * n) | 1; changed = await rgb(px, w, h).convolve({ width: k, height: 3, kernel: [...Array(k).fill(0), ...Array(k).fill(1), ...Array(k).fill(0)] }).raw().toBuffer(); break; }
    case 'blotch': { const f = await field(22); each((c, x, y) => { const v = (f[y * w + x]! - 128) / 128 * 26 * n; return [c[0] + v, c[1] - v * 0.7, c[2] - v * 0.5]; }); break; }
    case 'noise': each((c) => { const m = 34 * n; return [c[0] + (r() - 0.5) * m * 1.6, c[1] + (r() - 0.5) * m, c[2] + (r() - 0.5) * m * 1.9]; }); break;
    case 'posterize': { const s = 22 * n; each((c) => c.map((v) => { const lifted = v * 1.35 + 14; return Math.floor(lifted / s) * s; }) as [number, number, number]); break; }
    case 'tint': each((c) => [c[0] + 30 * n, c[1] - 14 * n, c[2] + 6 * n]); break;
    case 'clip': each((c) => c.map((v) => v * (1 + 0.7 * n)) as [number, number, number]); break;
    case 'clone': { const [dx, dy] = a.from!; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = Math.max(0, Math.min(w - 1, x + dx)), sy = Math.max(0, Math.min(h - 1, y + dy)); for (let k = 0; k < 3; k++) changed[(y * w + x) * 3 + k] = px[(sy * w + sx) * 3 + k]!; } break; }
    default: throw new Error(`Unknown defect type ${a.type}`);
  }
  const [bx, by, bw, bh] = a.box, edge = a.type === 'clone' ? 0.12 : 0.3, out = Buffer.from(px);
  for (let y = Math.max(0, by); y < Math.min(h, by + bh); y++) for (let x = Math.max(0, bx); x < Math.min(w, bx + bw); x++) {
    const d = Math.hypot((x - bx - bw / 2) / (bw / 2), (y - by - bh / 2) / (bh / 2)), m = Math.max(0, Math.min(1, (1 - d) / edge)), i = (y * w + x) * 3;
    for (let k = 0; k < 3; k++) out[i + k] = clamp(px[i + k]! * (1 - m) + changed[i + k]! * m);
  }
  return out;
}

const items = [], review = [];
for (const g of spec.regions) {
  const file = path.join(spec.root, `${g.photo}.jpg`), bytes = readFileSync(file), meta = await sharp(bytes).metadata();
  let px: Buffer = await sharp(bytes).toColourspace('srgb').removeAlpha().extract({ left: g.left, top: g.top, width: g.width, height: g.height }).raw().toBuffer();
  for (const [i, a] of (g.add ?? []).entries()) px = await addDefect(px, g.width, g.height, a, `${g.name}-${i}`);
  const source = { region: g.name, photo: g.photo, photoWidth: meta.width, photoHeight: meta.height, photoSha256: createHash('sha256').update(bytes).digest('hex'), box: [g.left, g.top, g.width, g.height] };
  items.push({ stage: 'native' as const, image: rgb(px, g.width, g.height), source }, { stage: 'enlarged' as const, image: rgb(px, g.width, g.height).resize(g.width * 2, g.height * 2, { kernel: 'lanczos3' }), source });
  review.push({ ...g, view: await rgb(px, g.width, g.height).jpeg({ quality: 92 }).toBuffer() });
}
const made = await saveViews(['native', 'enlarged'], items);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pick = (id: string, options: string[], now: string) => `<select data-k="${id}">${options.map((o) => `<option${o === now ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
writeFileSync(path.join(DIR, 'review.html'), `<!doctype html><meta charset="utf-8"><title>PhotoBridge answer key</title><style>body{font:16px/1.45 system-ui;max-width:1040px;margin:2em auto;padding:0 1em}.p{position:relative}.p img{width:100%;display:block}.b{position:absolute;border:2px solid #ff0;outline:1px solid #000}.b b{background:#ff0;color:#000;padding:0 5px;font-size:13px}section{margin:3em 0}.warn{background:#fff3cd;padding:.8em 1em}li{margin:.5em 0}textarea{width:100%;height:3.5em;font:inherit}.hide .b{display:none}button{font:inherit;padding:.4em 1em}#bar{position:sticky;top:0;background:#fff;padding:.6em 0;z-index:2}</style>
<h1>Answer key for the photo test</h1><p class="warn"><b>Private.</b> Don't show this page, or anything on it, to ChatGPT until the test is finished.</p>
<p>For each region, check that the list matches what you see. Say how serious each defect is and whether <b>you</b> would correct it. Note anything that's missing. When you finish, click <b>Copy my answers</b> and paste them to Claude Code.</p>
<div id="bar"><button onclick="document.body.classList.toggle('hide')">Show or hide the boxes</button> <button id="c">Copy my answers</button> <span id="s"></span></div>
${review.map((g, i) => `<section><h2>Region ${i + 1}</h2><div class="p"><img src="data:image/jpeg;base64,${g.view.toString('base64')}">${g.expected.map((e, j) => `<div class="b" style="left:${e.box[0] / g.width * 100}%;top:${e.box[1] / g.height * 100}%;width:${e.box[2] / g.width * 100}%;height:${e.box[3] / g.height * 100}%"><b>${j + 1}</b></div>`).join('')}</div>${g.expected.length ? `<ol>${g.expected.map((e, j) => `<li>${esc(e.defect)} (${e.origin === 'scan or film' ? 'real, on the slide or scan' : 'added for this test'})<br>Severity ${pick(`${g.name}.${j}.severity`, ['minor', 'moderate', 'significant', 'not a defect'], e.severity)} Correct it? ${pick(`${g.name}.${j}.correct_it`, ['yes', 'optional', 'no'], e.correct_it)}</li>`).join('')}</ol>` : '<p>No defects worth correcting expected here.</p>'}${g.notes ? `<p>${esc(g.notes)}</p>` : ''}<label>Anything missing or wrong?<textarea data-k="${g.name}.notes"></textarea></label></section>`).join('')}
<script>document.getElementById('c').onclick=async()=>{const o={};document.querySelectorAll('[data-k]').forEach(e=>{if(e.value)o[e.dataset.k]=e.value});const t=JSON.stringify(o);try{await navigator.clipboard.writeText(t);s.textContent='Copied'}catch{prompt('Copy this text:',t)}}</script>`);
console.log(`${made.length} images from ${spec.regions.length} regions. Review page: ${path.join(DIR, 'review.html')}`);
