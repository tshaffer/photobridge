// Permanent regression test for the Phase 1 picture 3 bug (2026-12-21). A slide sidecar from SlideScan has no process version;
// PhotoBridge adds the Adobe Color look, whose parameters carry their own <crs:ProcessVersion>. The old code found that nested copy,
// so it never wrote the sidecar's own process version: Camera Raw then guessed a legacy process and silently reset Exposure2012,
// Highlights2012, Shadows2012, Whites2012 and Blacks2012 to 0, and PhotoBridge's own check read the nested copy and reported 15.4.
// Part 1 needs no Photoshop. Part 2 (PB_TEST_PHOTOSHOP=1) renders through Camera Raw and checks the five settings took effect.
// On disposable copies in a separate folder.   npx tsx pv-regression-test.ts   |   PB_TEST_PHOTOSHOP=1 npx tsx pv-regression-test.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const HOME = process.env.HOME!, REAL = path.join(HOME, 'PhotoBridgeTrials/stage-d'), T = (process.env.STAGE_D_DIR = path.join(HOME, 'PhotoBridgeTrials/pv-tests')); mkdirSync(T, { recursive: true });
const { Session, PROCESS_VERSION } = await import('./session.ts');
const { getA, getTop, effectiveValue } = await import('./sidecar.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 300)})` : ''}`); };
const realActive = readFileSync(path.join(REAL, 'active.json'), 'utf-8');

// SlideScan's sidecar for DSC05614, as it was: orientation 6, a straightened crop, and no process version.
const XMP = path.join(T, 'slidescan-dsc05614-shape.xmp');
writeFileSync(XMP, `<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   tiff:Orientation="6"
   crs:HasCrop="True"
   crs:CropTop="0.166145"
   crs:CropLeft="0.076582"
   crs:CropBottom="0.838701"
   crs:CropRight="0.916803"
   crs:CropAngle="-5.913428"
   crs:CropConstrainToWarp="0"/>
 </rdf:RDF>
</x:xmpmeta>
`);
const ARW = path.join(HOME, 'PhotoBridgeTrials/stage-c/source/DSC02703.ARW');
const name = `pv-${Date.now() % 1e7}`;
execFileSync('npx', ['tsx', 'setup.ts', name, '--source', ARW, '--sidecar', XMP], { stdio: 'ignore', env: { ...process.env, STAGE_D_DIR: T } });
const s = new Session(path.join(T, name, 'state.json'));

console.log('== Part 1: the sidecar PhotoBridge writes');
const TONE = { exposure: 0.4, highlights: -20, shadows: 25, whites: 8, blacks: -6 };
s.setSliders(TONE);
const x = s.xml, look = x.match(/<crs:Look\b[\s\S]*?<\/crs:Look>/)?.[0] ?? '';
check('the Adobe Color look is kept, with its own nested process version', /Adobe Color/.test(look) && /<crs:ProcessVersion>15\.4<\/crs:ProcessVersion>/.test(look));
check(`the sidecar has its own top-level process version ${PROCESS_VERSION}`, getTop(x, 'crs:ProcessVersion') === PROCESS_VERSION, getTop(x, 'crs:ProcessVersion'));
check('exactly one top-level process version, and the look still has exactly one', (x.match(/\scrs:ProcessVersion="/g) ?? []).length === 1 && (look.match(/<crs:ProcessVersion>/g) ?? []).length === 1);
for (const [k, v] of [['Exposure2012', '+0.40'], ['Highlights2012', '-20'], ['Shadows2012', '+25'], ['Whites2012', '+8'], ['Blacks2012', '-6']] as const)
  check(`${k} is written at the top level`, Number(getTop(x, `crs:${k}`)) === Number(v), getTop(x, `crs:${k}`));
check('session_status reports the top-level process version', String(s.settings().settings.process_version).startsWith(PROCESS_VERSION), s.settings().settings.process_version);
check('a second change keeps one top-level process version', (() => { s.setSliders({ contrast: 5 }); return (s.xml.match(/\scrs:ProcessVersion="/g) ?? []).length === 1 && getTop(s.xml, 'crs:ProcessVersion') === PROCESS_VERSION; })());

console.log('== Part 1: reading what Camera Raw reports');
const lookOnly = `<rdf:Description crs:Exposure2012="0.00">\n<crs:Look><crs:Parameters><crs:ProcessVersion>15.4</crs:ProcessVersion><crs:Exposure2012>+0.40</crs:Exposure2012></crs:Parameters></crs:Look>\n</rdf:Description>`;
check('the trap: a plain lookup finds the look\'s nested process version when the sidecar has none', getA('<rdf:Description a="1">\n<crs:Look><crs:Parameters><crs:ProcessVersion>15.4</crs:ProcessVersion></crs:Parameters></crs:Look></rdf:Description>', 'crs:ProcessVersion') === '15.4');
check('the top-level lookup does not', getTop('<rdf:Description a="1">\n<crs:Look><crs:Parameters><crs:ProcessVersion>15.4</crs:ProcessVersion></crs:Parameters></crs:Look></rdf:Description>', 'crs:ProcessVersion') === null);
check('the render check reads the picture\'s value (0.00), not the look\'s (+0.40)', effectiveValue(lookOnly, 'crs:Exposure2012') === '0.00', effectiveValue(lookOnly, 'crs:Exposure2012'));
check('the render check finds no process version when only the look has one', effectiveValue(lookOnly, 'crs:ProcessVersion') === null, effectiveValue(lookOnly, 'crs:ProcessVersion'));

if (process.env.PB_TEST_PHOTOSHOP === '1') {
  console.log('== Part 2: Camera Raw (Photoshop)');
  try {
    await s.ensureRender(); // throws if any written setting is not in effect, or the size is wrong
    check('Camera Raw applied all the tone settings (the render check passed)', true);
    check(`Camera Raw rendered with process version ${PROCESS_VERSION}`, s.s.effective.ProcessVersion === PROCESS_VERSION, s.s.effective.ProcessVersion);
    for (const k of ['Exposure2012', 'Highlights2012', 'Shadows2012', 'Whites2012', 'Blacks2012']) check(`${k} in effect`, Number(s.s.effective[k]) === Number(getTop(s.xml, `crs:${k}`)), `${s.s.effective[k]} vs ${getTop(s.xml, `crs:${k}`)}`);
  } catch (e) { check('Camera Raw applied all the tone settings', false, (e as Error).message); }
  finally { // close only this test's render document
    const id = s.s.render?.docId;
    if (id) execFileSync('osascript', ['-e', 'on run argv', '-e', 'tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app" to do javascript (item 1 of argv)', '-e', 'end run',
      `for (var i = app.documents.length - 1; i >= 0; i--) if (app.documents[i].id === ${id}) app.documents[i].close(SaveOptions.DONOTSAVECHANGES); 1`]);
  }
} else console.log('(Part 2 skipped: set PB_TEST_PHOTOSHOP=1 to render through Camera Raw)');

check('the real active session is unchanged', readFileSync(path.join(REAL, 'active.json'), 'utf-8') === realActive);
console.log(`\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
