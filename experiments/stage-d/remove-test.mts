// EXPERIMENT: tests remove-lib.mts on the synthetic spotted picture. npx tsx remove-test.mts
import os from 'node:os'; import path from 'node:path'; import { disc, diff, img, ps, writeStroke, type Pt } from './remove-lib.mts';
const W = path.join(os.homedir(), 'PhotoBridgeTrials/remove-tool'), T = (n: string) => path.join(W, 't-' + n), N = 'synthetic.psd';
let pass = 0, fail = 0; const ok = (n: string, c: boolean, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  (${d})`); };
const use = `var d=use('${N}');`, reset = `${use} d.activeHistoryState=d.historyStates[0]; for (var i=0;i<d.historyStates.length;i++) if (d.historyStates[i].name==='synthetic.png') d.activeHistoryState=d.historyStates[i]; d.selection.deselect();`;
const snap = (n: string, l?: number) => ps(`${use} tif(d,'${T(n)}.tif'${l === undefined ? '' : ',' + l}); return 1;`);
const rm = (pts: Pt[], size: number, all = true, nl = false) => { writeStroke(T('stroke.bin'), pts); return Number(ps(`${use} return remove('${T('stroke.bin')}',${size},${all},${nl});`)); };
const red = (I: { d: Uint16Array; W: number }, x: number, y: number, r: number) => { let n = 0; for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) { const k = (j * I.W + i) * 3; if (I.d[k]! > 200 * 257 && I.d[k + 1]! < 90 * 257) n++; } return n; };
const spots: [number, number, number][] = [[600, 500, 14], [1200, 900, 22], [1800, 700, 10], [700, 1300, 30], [1700, 1300, 18]];
ps(reset + 'return 1;'); snap('0'); const base = await img(T('0.tif'));
// 1. one spot at a time, different positions and brush sizes
for (const [k, size] of [[0, 20], [2, 10], [3, 80], [4, 45]] as [number, number][]) {
  const [x, y, r] = spots[k]!, pts = disc(x, y, Math.max(r + 8, size / 2 + 1), size); ps(reset + 'return 1;'); const ms = rm(pts, size); snap('a'); const a = await img(T('a.tif')), D = diff(base, a, [pts], size);
  ok(`spot ${k} at ${x},${y}, brush ${size}: removed`, red(base, x, y, r) > 50 && red(a, x, y, r) === 0, `${ms} ms, red pixels ${red(base, x, y, r)} to ${red(a, x, y, r)}`);
  ok(`   only pixels in and next to the stroke changed`, D.far < 12 && D.n > 0, `${D.n} px, box ${D.box}, farthest ${D.far} px outside the brush`);
}
// 2. several strokes in a row
ps(reset + 'return 1;'); const all: Pt[][] = []; for (const [x, y, r] of spots) { const p = disc(x, y, r + 8, 24); all.push(p); rm(p, 24); } snap('m'); const m = await img(T('m.tif'));
ok('five strokes in a row remove five spots', spots.every(([x, y, r]) => red(m, x, y, r) === 0)); { const D = diff(base, m, all, 24); ok('   nothing else changed', D.far < 12, `${D.n} px, farthest ${D.far}`); }
ok('   one history step each', Number(ps(`${use} var h=hist(d),n=0; for (var i=0;i<h.length;i++) if (h[i]==='Remove Tool') n++; return n;`)) === 5, ps(`${use} return hist(d).join(' / ');`));
// 3. undo and retry
ps(`${use} var h=d.historyStates; d.activeHistoryState=h[h.length-2]; return 1;`); snap('u'); const u = await img(T('u.tif')); ok('undo brings back only the last spot', red(u, 1700, 1300, 18) > 50 && red(u, 700, 1300, 30) === 0);
ps(reset + 'return 1;'); snap('r'); ok('undoing everything restores the picture exactly', diff(base, await img(T('r.tif'))).n === 0);
const p1 = disc(1200, 900, 32, 30); rm(p1, 30); snap('z1'); const z1 = await img(T('z1.tif')); ps(reset + 'return 1;'); rm(p1, 30); snap('z2'); { const D = diff(z1, await img(T('z2.tif'))); ok('the same stroke again gives the same result', D.max <= 257, `${D.n} px differ, by at most ${(D.max / 257).toFixed(2)} of 255`); }
// 4. zoom and scroll position
for (const [n, js] of [['zoomed in on another corner (about 400%)', `for (var i=0;i<6;i++) app.runMenuItem(s('zoomIn'));`], ['zoomed far out', `for (var i=0;i<12;i++) app.runMenuItem(s('zoomOut'));`]] as [string, string][]) {
  ps(reset + js + 'return 1;'); const z = ps(`${use} var r=new ActionReference(); r.putProperty(s('property'),s('zoom')); r.putEnumerated(s('document'),s('ordinal'),s('targetEnum')); return executeActionGet(r).getUnitDoubleValue(s('zoom'));`);
  rm(p1, 30); snap('z3'); const D = diff(z1, await img(T('z3.tif'))); ok(`same result ${n}`, D.max <= 257, `zoom ${z}; ${D.n} px differ, by at most ${(D.max / 257).toFixed(2)} of 255`); }
ps(`app.runMenuItem(s('fitOnScreen')); return 1;`);
// 5. Sample All Layers on a separate layer
ps(reset + `var l=d.artLayers.add(); l.name='Retouch'; return 1;`); rm(p1, 30, true, false); const L = ps(`${use} return layers(d)+' | '+d.activeLayer.name+' '+d.layers[0].bounds.join(',');`); snap('l'); snap('lb', 1);
const lay = await img(T('l.tif')); ok('separate layer: spot gone in the whole picture', red(lay, 1200, 900, 22) === 0, L); ok('separate layer: the Background underneath is untouched, to the bit', diff(base, await img(T('lb.tif'))).n === 0);
ok('separate layer: nothing else changed', diff(base, lay, [p1], 30).far < 12, `farthest ${diff(base, lay, [p1], 30).far} px`);
ps(reset + `var l=d.artLayers.add(); l.name='Retouch'; return 1;`); let e = ''; try { rm(p1, 30, false, false); } catch (x) { e = String((x as any).stderr).slice(0, 220).replace(/\n/g, ' '); } snap('n'); ok('separate layer without Sample All Layers does nothing useful (control)', red(await img(T('n.tif')), 1200, 900, 22) > 50, e);
ps(reset + 'return 1;'); rm(p1, 30, true, true); ok('Photoshop can also make the layer itself', ps(`${use} return layers(d);`).split(',').length === 2, ps(`${use} return layers(d);`));
ps(reset + 'return 1;'); console.log(`${pass} passed, ${fail} failed`);
