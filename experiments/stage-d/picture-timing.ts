// Change F: the timing of whole pictures, from Tedography's export or preparation to the import check.
//   npx tsx picture-timing.ts <session> [<session>…]     (all sessions started with start_editing if none is named)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { knownSessions, pictureTiming } from './sitting.ts';
import { rows, TRIALS } from './store.ts';
const want = process.argv.slice(2), checks = rows('sessions.jsonl').filter((e) => e.event === 'import checked' && e.importedAt);
const list = want.length ? want : knownSessions().filter((k) => k.s.preparedAt).map((k) => k.name);
for (const n of list) {
  const s = JSON.parse(readFileSync(path.join(TRIALS, n, 'state.json'), 'utf-8'));
  console.log(`${n} (${s.stem}): ${pictureTiming(s, checks.filter((e) => e.session === n).at(-1)?.importedAt ?? null).text}`);
}
