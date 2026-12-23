// The safeguard with a Photoshop dialog open (needs Ted). Run: npx tsx safeguard-dialog.ts
// 1. Makes a small test document.  2. Asks Ted to open Image > Image Size and leave it open.
// 3. Sends a guarded edit while the dialog is open: it must not be reported as done, and further edits must be blocked.
// 4. Ted clicks Cancel.  5. The queued edit must have expired inside Photoshop: no change. A new edit then works.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Blocked, Busy, Guard, q, Refused } from './guard.ts';
import { TRIALS, record } from './store.ts';

const g = new Guard(); const dir = path.join(TRIALS, 'safeguard'); mkdirSync(dir, { recursive: true });
const work = path.join(dir, 'dialog-test.psd');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const made = await g.act<{ id: number }>('make test document', `var d = app.documents.add(UnitValue(1200,'px'), UnitValue(800,'px'), 300, 'PB dialog test', NewDocumentMode.RGB, DocumentFill.WHITE);
  var o = new PhotoshopSaveOptions(); d.saveAs(File(${q(work)}), o, false); return J({id: d.id});`, 60);
let state = (await g.probe(made.id)).doc!.state;
let e1: unknown = null, e2: unknown = null;
// The pre-edit checks pass while Photoshop is idle; the edit is sent only once the dialog is open, so it waits in Photoshop's queue.
const waitForDialog = async () => {
  console.log('\n>>> In Photoshop, choose Image > Image Size… and leave the dialog OPEN. Waiting for it (up to 3 minutes)…');
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) { try { await g.probe(made.id, 3); await sleep(1500); } catch (e) { if (e instanceof Busy) { console.log('Dialog detected (Photoshop not answering). Sending a guarded edit with a 10-second limit…'); return; } throw e; } }
  throw new Error('No dialog detected; stopping.');
};
try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'dialog test', timeoutSec: 10, body: `var l = d.artLayers.add(); l.name = 'SHOULD NOT EXIST';`, testHookBeforeSend: waitForDialog }); } catch (e) { e1 = e; }
console.log(`First edit: ${(e1 as Error)?.constructor.name}: ${(e1 as Error)?.message}`);
if (g.outstanding) try { await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'second', body: `var l = d.artLayers.add(); l.name = 'ALSO NOT';` }); } catch (e) { e2 = e; }
console.log(e2 ? `Second edit while unresolved: ${(e2 as Error).constructor.name}: ${(e2 as Error).message}` : 'Outcome already established before a second edit was tried.');
console.log('\n>>> Now click Cancel in the Image Size dialog. Waiting…');
while (g.outstanding) await g.reconcile();
const after = (await g.probe(made.id)).doc!;
const pass1 = (e1 instanceof Blocked || e1 instanceof Refused) && (e2 === null || e2 instanceof Blocked) && !after.layers.some((l) => /NOT/.test(l)) && after.state === state;
const r = await g.edit({ docId: made.id, docPath: work, expectedState: state, label: 'after dialog', body: `var l = d.artLayers.add(); l.name = 'after';` });
const pass2 = (await g.probe(made.id)).doc!.layers.filter((l) => l === 'after').length === 1;
record('safeguard.jsonl', { name: 'D1 dialog open', pass: pass1 && pass2, first: String(e1), second: String(e2), layers: after.layers });
console.log(`\n${pass1 && pass2 ? 'PASS' : 'FAIL'}: queued edit ${after.layers.some((l) => /NOT/.test(l)) ? 'WAS APPLIED' : 'never applied'}; editing ${e2 instanceof Blocked ? 'was blocked until resolved' : e2 === null ? 'resolved before a second try' : 'was NOT blocked'}; a new edit afterwards ${pass2 ? 'worked' : 'failed'} (${r.step}).`);
await g.act('close', `var d = docById(${made.id}); if (d) d.close(SaveOptions.DONOTSAVECHANGES); return J(true);`, 30);
