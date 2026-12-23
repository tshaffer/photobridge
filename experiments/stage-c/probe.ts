// First feasibility probe: open a copy of the ARW with dialogs off and report the document.
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, jsx, q, openDocs, log } from "./ps.ts";

const dir = join(ROOT, "work", "probe");
mkdirSync(dir, { recursive: true });
for (const ext of ["ARW", "xmp", "acr"]) cpSync(join(ROOT, "source", `DSC02703.${ext}`), join(dir, `DSC02703.${ext}`));

const before = await openDocs();
const t0 = performance.now();
const info = await jsx(`
  app.displayDialogs = DialogModes.NO;
  var d = app.open(File(${q(join(dir, "DSC02703.ARW"))}));
  var i = docInfo(d);
  var x = ''; try { x = d.xmpMetadata.rawData; } catch(e) { x = 'ERR ' + e; }
  i.xmpLength = x.length;
  i.crs = {};
  var keys = ['Temperature','Tint','Highlights2012','Shadows2012','CropAngle','CropTop','HasCrop','Exposure2012'];
  for (var k=0;k<keys.length;k++){ var m = x.match(new RegExp('crs:'+keys[k]+'="([^"]*)"')); i.crs[keys[k]] = m ? m[1] : null; }
  i.hasMask = x.indexOf('Facial Skin') >= 0;
  closeId(d.id);
  return J(i);
`);
const ms = Math.round(performance.now() - t0);
const after = await openDocs();
log("probe", { info, ms, before, after });
console.log(JSON.stringify({ info, ms, before, after }, null, 1));
