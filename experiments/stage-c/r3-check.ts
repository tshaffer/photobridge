// Are the from-scratch AI mask renders identical to each other (i.e. no mask computed)?
import { join } from "node:path";
import { ROOT } from "./ps.ts";
import { meanAbsDiff } from "./cr.ts";
const o = join(ROOT, "out", "r3");
const t = (n: string) => join(o, `${n}-test.tif`);
for (const [a, b] of [["s-faceskin", "s-sky"], ["s-faceskin", "s-subject"], ["s-faceskin", "c-new-ai"], ["s-faceskin", "s-faceskin-ref"]])
  console.log(a, b, JSON.stringify(await meanAbsDiff(t(a), t(b))));
