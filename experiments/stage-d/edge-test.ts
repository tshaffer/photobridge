// Straightening a crop that fills the picture (DSC06763): the crop must stay inside it, or Camera Raw ignores it.   npx tsx edge-test.ts
import { execFileSync } from 'node:child_process'; import { mkdirSync, readFileSync, rmSync } from 'node:fs'; import path from 'node:path';
const H = process.env.HOME!, T = (process.env.STAGE_D_DIR = H + '/PhotoBridgeTrials/edge-tests'), X = H + '/PhotoBridgeTrials/stage-d/inputs/DSC06763.slidescan.xmp'; mkdirSync(T, { recursive: true });
const { Session } = await import('./session.ts'), { changeGeometry, readCrop } = await import('./sidecar.ts');
let bad = 0, n = 0; const start = readCrop(readFileSync(X, 'utf-8'));
for (let o = 1; o <= 8; o++) for (let d = -15; d <= 15; d += 0.1) for (const left of [0, 6]) { if (Math.abs(d) < 0.05) continue; n++; let c = { ...start, orientation: o }; if (left) c = changeGeometry(c, { insets: { left } }).crop; const r = changeGeometry(c, { straighten: d }).crop; if ([r.left, r.top, r.right, r.bottom].some((v) => v < 0 || v > 1)) bad++; }
console.log(`${bad ? 'FAIL' : 'PASS'}  ${n} straightened crops, ${bad} outside the picture`);
execFileSync('npx', ['tsx', 'setup.ts', 'edge', '--source', '/Volumes/ShMedia/Tedography/Slides/Scans/TBatch-10/DSC06763.ARW', '--sidecar', X], { stdio: 'ignore', env: { ...process.env, STAGE_D_DIR: T } });
const s = new Session(path.join(T, 'edge/state.json'));
for (const d of [5, -5, 4, -4, 0.7, -0.7, -12]) { s.setGeometry({ straighten: d }); try { await s.ensureRender(); console.log(`PASS  straighten ${d} rendered at the expected size`); } catch (e) { bad++; console.log(`FAIL  straighten ${d}: ${e}`); } s.rawUndo(); }
execFileSync('osascript', ['-e', 'tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript "for(var i=app.documents.length-1;i>=0;i--){var f=\'\';try{f=app.documents[i].fullName.fsName}catch(e){}if(f.indexOf(\'/edge-tests/\')>=0||f.indexOf(\'/look-tests/\')>=0)app.documents[i].close(SaveOptions.DONOTSAVECHANGES)}1"']);
rmSync(T, { recursive: true }); process.exit(bad ? 1 : 0);
