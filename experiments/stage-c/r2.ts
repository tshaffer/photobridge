// R2: local adjustment-to-preview-ready cycle, 10 times.
import { readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, log, openDocs } from "./ps.ts";
import { prepare, render, measure, setAttr, maskBlock, GEOMETRY, getAttr, sha, checkFingerprints, checkTedDocs, save } from "./cr.ts";

const w = prepare("r2");
const out = join(ROOT, "out", "r2"); mkdirSync(out, { recursive: true });
const ORIGINAL = readFileSync(w.xmp, "utf8");
const arwHash = sha(w.arw), acrHash = sha(w.acr);
const ted = await openDocs();
checkFingerprints();

const psRss = () => {
  const pid = execFileSync("/usr/bin/pgrep", ["-f", "Adobe Photoshop 2027.app/Contents/MacOS/Adobe Photoshop 2027"]).toString().trim().split("\n")[0];
  return Number(execFileSync("/bin/ps", ["-o", "rss=", "-p", pid]).toString().trim()) / 1024; // MiB
};

const exposures = [0, 0.3, -0.3, 0.6, -0.6, 0.15, -0.15, 0.45, -0.45, 0];
const cycles: any[] = [];
const rss0 = psRss();
for (let i = 0; i < exposures.length; i++) {
  const ev = exposures[i];
  const t0 = performance.now();
  const xml = setAttr(ORIGINAL, "crs:Exposure2012", (ev >= 0 ? "+" : "") + ev.toFixed(2));
  writeFileSync(w.xmp, xml);
  const tWrite = performance.now() - t0;
  const whole = join(out, `c${i}-whole.jpg`), region = join(out, `c${i}-face.jpg`);
  // Native region: a 1200 x 1200 area around the face (from the mask's reference point, ~0.58, 0.35).
  const r = await render(w.arw, [
    { kind: "whole", long: 2000, path: whole, format: "jpg", quality: 10 },
    { kind: "region", x: 1300, y: 1000, w: 1200, h: 1200, path: region, format: "jpg", quality: 10 },
  ]);
  const ready = performance.now() - t0;
  const bytes = statSync(whole).size + statSync(region).size;
  const m = await measure(whole);
  const c = {
    i, exposure: ev, ms: { write: Math.round(tWrite), open: r.ms.open, whole: r.ms.exports[0], region: r.ms.exports[1], close: r.ms.close, total: Math.round(ready) },
    previewBytes: bytes, meanL: m.meanL, dims: [r.exports[0], r.exports[1]], rss: Math.round(psRss()),
    sidecarIntact: maskBlock(readFileSync(w.xmp, "utf8")) === maskBlock(ORIGINAL) && GEOMETRY.every((g) => getAttr(readFileSync(w.xmp, "utf8"), `crs:${g}`) === getAttr(ORIGINAL, `crs:${g}`)),
    arwUnchanged: sha(w.arw) === arwHash, acrUnchanged: sha(w.acr) === acrHash,
  };
  cycles.push(c); log("r2", c);
  if (!c.arwUnchanged || !c.acrUnchanged) throw new Error("STOP: ARW or .acr changed");
  await checkTedDocs(ted);
  console.log(JSON.stringify({ i, ev, ms: c.ms, kb: Math.round(bytes / 1024), L: m.meanL.toFixed(1), rss: c.rss }));
}
checkFingerprints();
writeFileSync(w.xmp, ORIGINAL);

// Did each preview reflect its own setting? Brightness order must follow exposure order.
const order = (a: number[]) => a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const distinct = cycles.slice(0, 9);
const followsSetting = JSON.stringify(order(distinct.map((c) => c.exposure))) === JSON.stringify(order(distinct.map((c) => c.meanL)));
const totals = cycles.map((c) => c.ms.total).sort((a, b) => a - b);
const summary = { medianMs: (totals[4] + totals[5]) / 2, slowestMs: totals[9], fastestMs: totals[0], followsSetting, firstAndLastSameL: Math.abs(cycles[0].meanL - cycles[9].meanL) < 0.01, rssStart: Math.round(rss0), rssEnd: cycles[9].rss, maxBytes: Math.max(...cycles.map((c) => c.previewBytes)) };
save(join(ROOT, "log", "r2-results.json"), { cycles, summary });
console.log(JSON.stringify(summary));
