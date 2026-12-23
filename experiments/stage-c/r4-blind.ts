// Rebuild R4's blind pairs without alpha channels, in a fresh random order.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { ROOT } from "./ps.ts";
const out = join(ROOT, "out", "r4-regions");
const FACES: Record<string, { w: number; h: number }> = { woman: { w: 1000, h: 1100 }, baby: { w: 900, h: 800 } };
const swap = Math.random() < 0.5;
for (const [n, g] of Object.entries(FACES)) {
  const a = await sharp(join(out, `A-${n}.tif`)).removeAlpha().png().toBuffer();
  const b = await sharp(join(out, `B-${n}.tif`)).removeAlpha().png().toBuffer();
  const [l, r] = swap ? [b, a] : [a, b];
  await sharp({ create: { width: g.w * 2 + 40, height: g.h, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .composite([{ input: l, left: 0, top: 0 }, { input: r, left: g.w + 40, top: 0 }]).jpeg({ quality: 95 }).toFile(join(out, "blind", `${n}-pair2.jpg`));
}
writeFileSync(join(ROOT, "log", "r4-regions-blind-key2.json"), JSON.stringify({ left: swap ? "B (Photoshop)" : "A (Camera Raw original)", right: swap ? "A (Camera Raw original)" : "B (Photoshop)" }));
console.log("done");
