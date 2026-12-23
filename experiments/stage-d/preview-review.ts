// Opens a comparison in macOS Preview for Ted, at review and approval points (compare_before_after with open_in_preview).
// Each review gets fresh copies in the session's review/ folder (APFS clones: instant, no extra space), so Preview never shows
// an older version of a file that PhotoBridge has since rewritten. Before opening them, it closes only the Preview documents
// whose files are in that folder (earlier PhotoBridge reviews of this session) and deletes those older copies. It then places
// the new windows exactly on top of each other, each filling the screen (Ted's choice for every comparison, 22 Dec 2026), and leaves Preview behind the app Ted is using. It never touches other Preview windows, the session's own image
// files or Photoshop.
// Closing and arranging windows needs macOS Automation permission for Preview (asked once). Without it, the files are still
// opened, and the result says what could not be done. Any failure is reported, never thrown.
import { execFile } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
const run = promisify(execFile);

export interface PreviewItem { label: string; file: string }
export interface PreviewResult { opened: string[]; arranged: boolean; closedEarlier: number; problem: string | null }

const JXA_CLOSE = `function run(argv) {
  var dir = argv[0], P = Application('Preview'), n = 0;
  if (!P.running()) return 0;
  var docs = P.documents(), mine = [];
  for (var i = 0; i < docs.length; i++) { try { var p = docs[i].path(); if (p && p.indexOf(dir) === 0) mine.push(docs[i]); } catch (e) {} }
  for (var j = 0; j < mine.length; j++) { try { mine[j].close({ saving: 'no' }); n++; } catch (e) {} }
  return n;
}`;
const JXA_ARRANGE = `ObjC.import('AppKit');
function run(argv) {
  var files = JSON.parse(argv[0]), P = Application('Preview');
  var full = $.NSScreen.mainScreen.frame, vis = $.NSScreen.mainScreen.visibleFrame;
  var top = full.size.height - (vis.origin.y + vis.size.height), left = vis.origin.x, w = vis.size.width, h = vis.size.height;
  var placed = 0;
  for (var t = 0; t < 40 && placed < files.length; t++) {
    placed = 0;
    var wins = P.windows();
    for (var k = 0; k < files.length; k++) {
      for (var i = 0; i < wins.length; i++) {
        try { if (wins[i].document().path() === files[k]) { wins[i].bounds = { x: left, y: top, width: w, height: h }; placed++; break; } } catch (e) {}
      }
    }
    if (placed < files.length) delay(0.25);
  }
  for (var j = files.length - 1; j >= 0; j--) { // first item in front, the rest behind it in order
    var ws = P.windows();
    for (var m = 0; m < ws.length; m++) { try { if (ws[m].document().path() === files[j]) { ws[m].index = 1; delay(0.1); break; } } catch (e) {} }
  }
  return placed; // Preview is not brought forward: Ted may be working in ChatGPT
}`;
const jxa = async (script: string, args: string[]) => { if (process.env.PB_PREVIEW_SCRIPTING === 'off') throw new Error('not allowed (scripting turned off for a test)'); return (await run('osascript', ['-l', 'JavaScript', '-e', script, ...args], { timeout: 30000 })).stdout.trim(); };
const why = (e: unknown) => { const m = (e as Error).message ?? String(e); return /-1743|not allowed|Not authorized/i.test(m) ? 'macOS has not allowed PhotoBridge to control Preview (System Settings → Privacy & Security → Automation)' : m.split('\n').filter(Boolean).pop()!.slice(0, 200); };

/** Closes this session's comparison windows, and nothing else in Preview: only documents whose files are in reviewDir. The files stay.
 *  Returns how many were closed, and why not if Preview could not be asked. */
export async function closeReview(reviewDir: string): Promise<{ closed: number; problem: string | null }> {
  if (!existsSync(reviewDir)) return { closed: 0, problem: null };
  try { return { closed: Number(await jxa(JXA_CLOSE, [reviewDir.endsWith('/') ? reviewDir : reviewDir + '/'])) || 0, problem: null }; }
  catch (e) { return { closed: 0, problem: why(e) }; }
}

/** items in the order they should appear: the first in front, the rest behind it. Command-` flips between them. reviewDir: the session's review folder. */
/** items: label first in each file name (Preview shows the name as the window title, cut short), then the photo's name and the time. */
export async function openInPreview(items: PreviewItem[], reviewDir: string, opts: { arrange?: boolean; name?: string } = {}): Promise<PreviewResult> {
  const res: PreviewResult = { opened: [], arranged: false, closedEarlier: 0, problem: null };
  const problems: string[] = [];
  try {
    mkdirSync(reviewDir, { recursive: true });
    const dir = reviewDir.endsWith('/') ? reviewDir : reviewDir + '/';
    try { res.closedEarlier = Number(await jxa(JXA_CLOSE, [dir])) || 0; } catch (e) { problems.push(`earlier comparison windows were not closed: ${why(e)}`); }
    const keepOld = problems.length > 0; // if they could not be closed, their files stay too
    if (!keepOld) for (const f of readdirSync(reviewDir)) rmSync(path.join(reviewDir, f), { force: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
    const copies = items.map((it, i) => {
      if (!existsSync(it.file)) throw new Error(`${it.file} is missing`);
      const safe = (t: string) => t.replace(/[^\w-]+/g, '-'), to = path.join(reviewDir, `${String(i + 1).padStart(2, '0')}-${safe(it.label)}${opts.name ? `-${safe(opts.name)}` : ''}-${stamp}${path.extname(it.file)}`);
      copyFileSync(it.file, to, constants.COPYFILE_FICLONE);
      return to;
    });
    for (const f of copies) { await run('open', ['-g', '-a', 'Preview', f], { timeout: 30000 }); res.opened.push(f); } // one at a time: one window each
    if (opts.arrange !== false) {
      try { const n = Number(await jxa(JXA_ARRANGE, [JSON.stringify(copies)])); res.arranged = n === copies.length; if (!res.arranged) problems.push(`only ${n} of ${copies.length} windows could be placed on top of each other`); }
      catch (e) { problems.push(`the windows were not arranged: ${why(e)}`); }
    }
  } catch (e) { problems.push(`Preview could not be opened: ${why(e)}`); }
  res.problem = problems.length ? problems.join('; ') : null;
  return res;
}
