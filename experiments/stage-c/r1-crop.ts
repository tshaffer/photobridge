import sharp from "sharp";
import { locate } from "./cr.ts";
const o = "/Users/tedshaffer/PhotoBridgeTrials/stage-c/out/r1/";
// crop-top.tif is 1200 tall at analysis scale; take its central 80% and find it in base.tif.
const m = await sharp(o + "crop-top.tif").metadata();
const L = Math.round(m.width! * 0.1), T = Math.round(m.height! * 0.1), W = Math.round(m.width! * 0.8), H = Math.round(m.height! * 0.8);
await sharp(o + "crop-top.tif").extract({ left: L, top: T, width: W, height: H }).toFile(o + "crop-top-center.tif");
const bm = await sharp(o + "base.tif").metadata();
// Both analysis images share the scale 1200/longEdge; long edges are 4751 (base) and 4769 (crop-top).
const s = (1200 / 4769) / (1200 / 4751);
const r = await locate(o + "base.tif", o + "crop-top-center.tif", bm.width!, Math.round(W / s));
const f = 4751 / 1200;
console.log(JSON.stringify({ ...r, patchOriginInCropTop: [L, T], fullRes: { x: Math.round((r.x - L / s) * f), y: Math.round((r.y - T / s) * f) } }));
