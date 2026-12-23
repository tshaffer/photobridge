// open_in_preview: the Preview part of compare_before_after, on copies of a real session's comparison images.
// Reads the session's files only; writes only to a review folder outside the session. Opens Preview windows on screen.
//   npx tsx preview-test.ts <session>                         (Preview scripting turned off: opening only, and the fallback)
//   PB_PREVIEW_SCRIPTING=on npx tsx preview-test.ts <session>  (also closing and arranging; macOS asks once for permission)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
if (process.env.PB_PREVIEW_SCRIPTING !== 'on') process.env.PB_PREVIEW_SCRIPTING = 'off';
const { closeReview, openInPreview } = await import('./preview-review.ts');
const HOME = process.env.HOME!, S = path.join(HOME, 'PhotoBridgeTrials/stage-d', process.argv[2] ?? 'dsc05525-p7');
const REVIEW = path.join(HOME, 'PhotoBridgeTrials/preview-tests/review');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 300)})` : ''}`); };
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');

const before = path.join(S, 'before'), starts = readdirSync(before).filter((f) => /^start-.*\.tif$/.test(f)).map((f) => path.join(before, f));
const NAME = JSON.parse(readFileSync(path.join(S, 'state.json'), 'utf-8')).stem as string;
const items = [{ label: 'Original', file: starts[0]! }, { label: 'Before', file: path.join(before, 'photoshop-start.tif') }, { label: 'After', file: path.join(before, 'current.tif') }];
const sessionFiles = [...readdirSync(S, { recursive: true }) as string[]].map((f) => path.join(S, f)).filter((f) => /\.(tif|psd|json|xmp|ARW)$/.test(f) && existsSync(f));
const listing = () => (readdirSync(S, { recursive: true }) as string[]).sort().join('\n'), list0 = listing();
const fp0 = new Map(sessionFiles.map((f) => [f, sha(f)]));
rmSync(path.dirname(REVIEW), { recursive: true, force: true }); mkdirSync(REVIEW, { recursive: true });
const scripting = process.env.PB_PREVIEW_SCRIPTING === 'on';
console.log(`== ${path.basename(S)}, Preview scripting ${scripting ? 'on' : 'off'}`);

const r1 = await openInPreview(items, REVIEW, { name: NAME });
check('first review: three files opened in order, label first, then the photo\'s name and the time', r1.opened.length === 3 && r1.opened.every((f, i) => new RegExp(`^0${i + 1}-${items[i]!.label}-${NAME}-\\d{8}-\\d{6}\\.tif$`).test(path.basename(f))), r1.opened.map((f) => path.basename(f)).join(', '));
check('the opened files are exact copies of the session images', r1.opened.every((f, i) => sha(f) === sha(items[i]!.file)));
check('the copies are in the review folder, not the session folder', r1.opened.every((f) => f.startsWith(REVIEW + '/')));
if (scripting) { const w = JSON.parse(execFileSync('osascript', ['-l', 'JavaScript', '-e', `var o=[]; Application('Preview').windows().forEach(function(w){ try { if (w.document().path().indexOf(${JSON.stringify(REVIEW)})===0) o.push([w.name(), JSON.stringify(w.bounds())]); } catch(e){} }); JSON.stringify(o)`], { encoding: 'utf-8' })) as string[][];
  check('windows on top of each other, same size and place, first in front, no problem reported', r1.arranged && r1.problem === null && w.length === 3 && w.every((x, i) => x[0]!.startsWith(`0${i + 1}-`) && x[1] === w[0]![1]), `${r1.problem} ${JSON.stringify(w)}`); }
else check('without permission: files still open, and the problem is reported, not thrown', !r1.arranged && /not allowed|has not allowed/.test(r1.problem ?? ''), r1.problem);

await new Promise((res) => setTimeout(res, 1500));
const r2 = await openInPreview(items.slice(1), REVIEW, { name: NAME });
const left = readdirSync(REVIEW).filter((f) => !f.startsWith('._'));
if (scripting) {
  check('second review: the first review\'s 3 windows were closed', r2.closedEarlier === 3, r2.closedEarlier);
  check('second review: only the new copies remain in the review folder', left.length === 2 && r2.opened.every((f) => left.includes(path.basename(f))), left.join(', '));
  check('second review: arranged, no problem', r2.arranged && r2.problem === null, r2.problem);
} else {
  check('second review without permission: earlier copies are kept (their windows may still be open)', left.length === 5, left.join(', '));
  check('second review, no framing change: only Before and After, numbered 01 and 02', r2.opened.length === 2 && /^01-Before-/.test(path.basename(r2.opened[0]!)) && /^02-After-/.test(path.basename(r2.opened[1]!)), r2.opened.map((f) => path.basename(f)).join(', '));
}
// Closing after Ted's decision: only this folder's windows, never another picture he has open.
if (scripting) {
  const other = path.join(path.dirname(REVIEW), 'teds-own-picture.tif'); execFileSync('/bin/cp', ['-c', items[1]!.file, other]); execFileSync('open', ['-g', '-a', 'Preview', other]); await new Promise((z) => setTimeout(z, 1500));
  const open = () => JSON.parse(execFileSync('osascript', ['-l', 'JavaScript', '-e', `JSON.stringify(Application('Preview').documents().map(function(d){ try { return d.path(); } catch(e) { return ''; } }))`], { encoding: 'utf-8' })) as string[];
  const was = open(), t0 = Date.now(), c = await closeReview(REVIEW), now = open();
  check('after the decision: both comparison windows closed', c.closed === 2 && !c.problem && !now.some((f) => f.startsWith(REVIEW + '/')), `${Date.now() - t0} ms`);
  check('every other Preview window stays open', now.includes(other) && now.length === was.length - 2, `${now.length} left`);
  check('a second time: nothing to close', (await closeReview(REVIEW)).closed === 0);
  await closeReview(path.dirname(REVIEW));
} else { const c = await closeReview(REVIEW); check('closing without permission: reported, not thrown', c.closed === 0 && /not allowed/.test(c.problem ?? ''), c.problem); }
const r3 = await openInPreview([{ label: 'missing', file: path.join(REVIEW, 'no-such.tif') }], REVIEW, { arrange: false });
check('a missing file: reported, not thrown, nothing opened', r3.opened.length === 0 && /missing/.test(r3.problem ?? ''), r3.problem);
check('every session file is unchanged', [...fp0].every(([f, h]) => existsSync(f) && sha(f) === h), `${fp0.size} files`);
check('nothing was added to the session folder', listing() === list0);
console.log(`\n${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
