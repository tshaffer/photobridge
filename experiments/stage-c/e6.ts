// E6: with Photoshop Beta also running, scripts must reach Photoshop 2027, verified, or refuse.
import { execFile, execFileSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, APP, log, openDocs, jsx } from "./ps.ts";
import { prepare, render, checkFingerprints, checkTedDocs, save } from "./cr.ts";

const BETA = "/Applications/Adobe Photoshop (Beta)/Adobe Photoshop (Beta).app";
const ask = (app: string, js: string) => new Promise<string>((res, rej) =>
  execFile("/usr/bin/osascript", ["-e", `with timeout of 20 seconds\ntell application "${app}" to do javascript ${JSON.stringify(js)}\nend timeout`], { timeout: 30000 },
    (e, o, se) => (e ? rej(new Error(se || e.message)) : res(o.trim()))));
const running = (needle: string) => { try { return execFileSync("/usr/bin/pgrep", ["-f", needle]).toString().trim().split("\n").filter(Boolean); } catch { return []; } };

/** The identity check PhotoBridge would run before each command. */
async function identify() {
  const s = await ask(APP, "app.version + '|' + app.path.fsName");
  const [version, path] = s.split("|");
  const ok = version.startsWith("28.0") && path.includes("Adobe Photoshop 2027");
  return { version, path, ok };
}

const ted = await openDocs();
checkFingerprints();
const betaWasRunning = running("Adobe Photoshop (Beta).app/Contents/MacOS").length > 0;
const r: any = { betaWasRunning };
if (!betaWasRunning) {
  execFileSync("/usr/bin/open", ["-g", "-a", BETA]);
  const t0 = Date.now();
  for (;;) {
    try { r.betaVersion = await ask(BETA, "app.version"); break; } catch { if (Date.now() - t0 > 180000) throw new Error("Beta did not answer in 3 minutes"); await new Promise((s) => setTimeout(s, 3000)); }
  }
  r.betaStartMs = Date.now() - t0;
}
r.processes = { ps2027: running("Adobe Photoshop 2027.app/Contents/MacOS").length, beta: running("Adobe Photoshop (Beta).app/Contents/MacOS").length };
r.identity = [];
for (let i = 0; i < 5; i++) r.identity.push(await identify());
// A real operation while both run: open the ARW copy and render. It must land in 2027, not the Beta.
const betaDocsBefore = Number(await ask(BETA, "app.documents.length"));
const w = prepare("e6");
const rr = await render(w.arw, [{ kind: "whole", long: 800, path: join(ROOT, "out", "e6-whole.jpg"), format: "jpg", quality: 8 }], { keepOpen: true });
r.renderLandedIn2027 = (await jsx(`return J(docById(${rr.info.id}) !== null);`)) === true;
r.betaDocsDuring = Number(await ask(BETA, "app.documents.length"));
await jsx(`closeId(${rr.info.id}); return J(true);`);
r.betaDocsUnchanged = r.betaDocsDuring === betaDocsBefore;
// A check that must refuse: identity as seen from the Beta fails PhotoBridge's test.
const b = (await ask(BETA, "app.version + '|' + app.path.fsName")).split("|");
r.betaWouldBeRefused = !(b[0].startsWith("28.0") && b[1].includes("Adobe Photoshop 2027"));
r.pass = r.identity.every((x: any) => x.ok) && r.renderLandedIn2027 && r.betaDocsUnchanged && r.betaWouldBeRefused;
// Quit the Beta only if this test started it and it has no documents.
if (!betaWasRunning && Number(await ask(BETA, "app.documents.length")) === 0) {
  execFileSync("/usr/bin/osascript", ["-e", `tell application "${BETA}" to quit`]);
  r.betaQuit = true;
}
await checkTedDocs(ted); checkFingerprints();
log("e6", r); save(join(ROOT, "log", "e6.json"), r);
console.log(JSON.stringify(r, null, 1));
