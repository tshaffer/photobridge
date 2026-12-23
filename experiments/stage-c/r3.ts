// R3a and R3c: Camera Raw masks through the sidecar. (R3b, the Camera Raw Filter, runs with Ted present.)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { ROOT, log, openDocs } from "./ps.ts";
import { prepare, render, sha, checkFingerprints, checkTedDocs, save } from "./cr.ts";

const out = join(ROOT, "out", "r3"); mkdirSync(out, { recursive: true });
const ted = await openDocs();
checkFingerprints();
const AN = 1200;

/** Where do two renders differ? Fraction changed, bounding box and centroid (as fractions of the image), plus a picture. */
async function diffMap(a: string, b: string, name: string, thresh = 6) {
  const A = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const B = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = A.info; const vis = Buffer.alloc(W * H);
  let n = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3; const d = (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2])) / 3;
    vis[y * W + x] = Math.min(255, d * 8);
    if (d > thresh) { n++; sx += x; sy += y; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  await sharp(vis, { raw: { width: W, height: H, channels: 1 } }).png().toFile(join(out, `${name}-diff.png`));
  return n ? { changed: n / (W * H), bbox: [x0 / W, y0 / H, x1 / W, y1 / H].map((v) => +v.toFixed(3)), centroid: [+(sx / n / W).toFixed(3), +(sy / n / H).toFixed(3)] } : { changed: 0 };
}

const results: any = {};
async function case_(name: string, mutate: (xml: string, w: ReturnType<typeof prepare>) => string) {
  const w = prepare(`r3-${name}`);
  const original = readFileSync(w.xmp, "utf8");
  const base = join(out, `${name}-base.tif`), test = join(out, `${name}-test.tif`);
  await render(w.arw, [{ kind: "whole", long: AN, path: base, format: "tif8" }]);
  const arwHash = sha(w.arw);
  const acrBefore = existsSync(w.acr) ? sha(w.acr) : null;
  const xml = mutate(original, w);
  writeFileSync(w.xmp, xml);
  const acrAfterWrite = existsSync(w.acr) ? sha(w.acr) : null;
  const r = await render(w.arw, [{ kind: "whole", long: AN, path: test, format: "tif8" }, { kind: "whole", long: 1600, path: join(out, `${name}-test.jpg`), format: "jpg", quality: 10 }]);
  const res = {
    diff: await diffMap(base, test, name),
    arwUnchanged: sha(w.arw) === arwHash, acrBefore, acrAfterWrite, acrAfterOpen: existsSync(w.acr) ? sha(w.acr) : null,
    sidecarRewritten: readFileSync(w.xmp, "utf8") !== xml,
    docMaskDigests: [...r.docXmp.matchAll(/<crs:MaskDigest>([^<]*)</g)].map((m) => m[1]),
    docCorrections: [...r.docXmp.matchAll(/<crs:CorrectionName>([^<]*)</g)].map((m) => m[1]),
    ms: r.ms.total,
  };
  results[name] = res; log("r3", { name, ...res });
  if (!res.arwUnchanged) throw new Error("STOP: ARW changed");
  checkFingerprints(); await checkTedDocs(ted);
  console.log(name, JSON.stringify(res));
}

// R3a: strengthen the existing Facial Skin mask's adjustment so its reach is visible.
if (process.argv[2] !== "scratch") await case_("a-existing", (x) => x.replace('crs:LocalExposure2012="0.075"', 'crs:LocalExposure2012="1.0"'));

// R3c-1: a radial (shape) mask written into the sidecar, +1 EV, centered at (0.5, 0.5) in sidecar coordinates.
const uid = () => randomUUID().replace(/-/g, "").toUpperCase();
const END = "    </rdf:Seq>\n   </crs:MaskGroupBasedCorrections>";
if (process.argv[2] !== "scratch") await case_("c-radial", (x) => {
  if (!x.includes(END)) throw new Error("mask block end not found");
  return x.replace(END, `     <rdf:li>
      <rdf:Description
       crs:What="Correction"
       crs:CorrectionAmount="1"
       crs:CorrectionActive="true"
       crs:CorrectionName="PhotoBridge radial test"
       crs:CorrectionSyncID="${uid()}"
       crs:LocalExposure2012="1"
       crs:LocalCurveRefineSaturation="100">
      <crs:CorrectionMasks>
       <rdf:Seq>
        <rdf:li
         crs:What="Mask/CircularGradient"
         crs:MaskActive="true"
         crs:MaskName="Radial Gradient 1"
         crs:MaskBlendMode="0"
         crs:MaskInverted="false"
         crs:MaskSyncID="${uid()}"
         crs:MaskValue="1"
         crs:Top="0.40"
         crs:Left="0.40"
         crs:Bottom="0.60"
         crs:Right="0.60"
         crs:Angle="0"
         crs:Midpoint="50"
         crs:Roundness="0"
         crs:Feather="50"
         crs:Flipped="false"
         crs:Version="2"/>
       </rdf:Seq>
      </crs:CorrectionMasks>
      </rdf:Description>
     </rdf:li>
${END}`);
});

// R3c-2: a "new" AI Facial Skin mask: the same description with its fingerprints removed and no .acr file.
if (process.argv[2] !== "scratch") await case_("c-new-ai", (x, w) => {
  rmSync(w.acr);
  return x
    .replace('crs:LocalExposure2012="0.075"', 'crs:LocalExposure2012="1.0"')
    .replace(/\s+crs:(InputDigest|InputDigestVersion|LocalInputDigest|LocalInputDigestVersion|MaskDigest)="[^"]*"/g, "")
    .replace(/crs:CorrectionSyncID="[^"]*"/, `crs:CorrectionSyncID="${uid()}"`)
    .replace(/crs:MaskSyncID="[^"]*"/, `crs:MaskSyncID="${uid()}"`);
});

// R3c-3: AI masks written from scratch, with only the fields PhotoBridge could know.
const aiMask = (name: string, extra: string) => (x: string, w: ReturnType<typeof prepare>) => {
  rmSync(w.acr);
  const start = x.indexOf("<crs:MaskGroupBasedCorrections>");
  const end = x.indexOf("</crs:MaskGroupBasedCorrections>") + "</crs:MaskGroupBasedCorrections>".length;
  return x.slice(0, start) + `<crs:MaskGroupBasedCorrections>
    <rdf:Seq>
     <rdf:li>
      <rdf:Description
       crs:What="Correction"
       crs:CorrectionAmount="1"
       crs:CorrectionActive="true"
       crs:CorrectionName="${name}"
       crs:CorrectionSyncID="${uid()}"
       crs:LocalExposure2012="1"
       crs:LocalCurveRefineSaturation="100">
      <crs:CorrectionMasks>
       <rdf:Seq>
        <rdf:li
         crs:What="Mask/Image"
         crs:MaskActive="true"
         crs:MaskName="${name}"
         crs:MaskBlendMode="0"
         crs:MaskInverted="false"
         crs:MaskSyncID="${uid()}"
         crs:MaskValue="1"
         crs:MaskVersion="1"
         ${extra}/>
       </rdf:Seq>
      </crs:CorrectionMasks>
      </rdf:Description>
     </rdf:li>
    </rdf:Seq>
   </crs:MaskGroupBasedCorrections>` + x.slice(end);
};
const only = process.argv[2];
if (only === "scratch") {
  await case_("s-faceskin", aiMask("Facial Skin", 'crs:MaskSubType="0" crs:MaskSubCategoryID="2"'));
  await case_("s-faceskin-ref", aiMask("Facial Skin", 'crs:MaskSubType="0" crs:MaskSubCategoryID="2" crs:ReferencePoint="0.580178 0.347092"'));
  await case_("s-subject", aiMask("Subject", 'crs:MaskSubType="1"'));
  await case_("s-sky", aiMask("Sky", 'crs:MaskSubType="2"'));
}
save(join(ROOT, "log", `r3-results${only ? "-" + only : ""}.json`), results);
