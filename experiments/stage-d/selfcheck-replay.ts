// Runs the import check and the self-check on every real delivery, read only (nothing is logged, no session is changed), to compare
// them with Claude Code's findings by hand:   npx tsx selfcheck-replay.ts [session …]
import { existsSync } from 'node:fs';
import { describeSelfCheck, selfCheck } from './selfcheck.ts';
import { Session } from './session.ts';
import { checkImport, knownSessions } from './sitting.ts';
const only = process.argv.slice(2), full = only.length > 0; let n = 0, clean = 0;
for (const k of knownSessions().filter((x) => (full ? only.includes(x.name) : true))) {
  const s = new Session(k.file); if (!s.s.delivered || !s.s.target || !existsSync(s.s.delivered.record)) continue;
  const t0 = Date.now(), r = await checkImport(s.s, s.checkOriginals()), t1 = Date.now(), c = r.importedFile ? await selfCheck(s.s, r.importedFile) : null;
  const meta = r.importedFile ? (await s.checkMetadata(r.importedFile)).filter((l) => /PROBLEM/.test(l)) : [];
  n++; const ok = r.outcome === 'verified' && !!c && !c.problems.length && !c.questions.length && !meta.length; if (ok) clean++;
  console.log(`${ok ? 'OK  ' : 'LOOK'} ${s.s.name.padEnd(26)} import ${r.outcome}; self-check ${c ? `${c.ok.length} ok, ${c.problems.length} problems, ${c.questions.length} questions` : 'not run'}; ${(t1 - t0) / 1000 | 0} s + ${((Date.now() - t1) / 1000).toFixed(1)} s; ${c?.ok.find((x) => /difference/.test(x))?.replace(/.*difference /, '').replace(')', '') ?? ''}`);
  if (full && c) console.log([...r.lines, ...meta, describeSelfCheck(c)].join('\n'));
  else for (const x of [...(r.outcome === 'verified' ? [] : r.lines), ...meta, ...(c?.problems ?? []), ...(c?.questions ?? []), ...(c?.notes ?? [])]) console.log(`       ${x}`);
}
console.log(`${clean} of ${n} deliveries completely clean.`);
