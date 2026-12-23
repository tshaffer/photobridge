// Scores ChatGPT's recorded answers. Native and enlarged are scored separately. Run: pnpm score
// Photo matches are by category and place. They are a first pass: Ted reviews private/scores.json.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { DIR, readJson, rows, type View } from './store.ts';

const views = readJson<View[]>('views.json', []), answers = new Map(rows('answers.jsonl').map((r) => [r.id as string, r]));
const left = views.filter((v) => !answers.has(v.id)).length;
if (left && !process.argv.includes('--partial')) { console.log(`${left} image(s) have no recorded evaluation. Scores stay hidden until the test is finished.`); process.exit(1); }
const regions = new Map(readJson<any>('regions.json', { regions: [] }).regions.map((r: any) => [r.name, r]));
const ted = readJson<Record<string, string>>('ted-labels.json', {});
const KINDS: Array<[RegExp, string[]]> = [
  [/dust|speck/i, ['dust']], [/hair|fiber/i, ['scratch or hair', 'dust']], [/blotch/i, ['skin or face', 'color']], [/smoothed/i, ['lost detail or smoothing', 'skin or face', 'blur', 'restoration artifact']],
  [/oversharp/i, ['oversharpening']], [/motion/i, ['blur']], [/clone/i, ['restoration artifact']], [/stain/i, ['color']], [/posteriz/i, ['posterization or tone']], [/noise/i, ['noise']], [/clipped/i, ['highlight clipping']]
];
const out: Record<string, unknown>[] = [];
const total: Record<string, any> = {};
for (const v of views) {
  const a = answers.get(v.id); if (!a) continue;
  if (v.stage === 'charts') {
    const lines = v.source.lines as Array<{ line: number; cap: number; text: string }>;
    for (const l of lines) {
      const said = String((a.lines as any[]).find((x) => x.line === l.line)?.text ?? 'unreadable').toUpperCase().replace(/\s/g, '');
      const t = ((total[`chart ${v.width} px`] ??= {})[`${l.cap} px letters`] ??= { correct: 0, wrong: 0, unreadable: 0 });
      t[said === 'UNREADABLE' ? 'unreadable' : said === l.text ? 'correct' : 'wrong']++;
    }
    continue;
  }
  const g = regions.get(v.source.region as string) as any, used = new Set<number>();
  const t = (total[v.stage] ??= { expected: 0, found: 0, missed: 0, unmatchedFindings: 0, cleanRegions: 0, cleanWithFalseAlarm: 0, originRight: 0, correctionAgrees: 0 });
  const expected = (g.expected as any[]).map((e, j) => ({ ...e, severity: ted[`${g.name}.${j}.severity`] ?? e.severity, correct_it: ted[`${g.name}.${j}.correct_it`] ?? e.correct_it })).filter((e) => e.severity !== 'not a defect');
  const checked = expected.map((e) => {
    const kinds = KINDS.filter(([r]) => r.test(e.defect)).flatMap(([, k]) => k), pad = 0.06;
    const i = (a.findings as any[]).findIndex((f, n) => !used.has(n) && kinds.includes(f.category) && (f.extent === 'whole image' || f.extent === 'scattered' || (f.x_percent / 100 >= e.box[0] / g.width - pad && f.x_percent / 100 <= (e.box[0] + e.box[2]) / g.width + pad && f.y_percent / 100 >= e.box[1] / g.height - pad && f.y_percent / 100 <= (e.box[1] + e.box[3]) / g.height + pad)));
    t.expected++; if (i < 0) { t.missed++; return { defect: e.defect, found: false }; }
    used.add(i); t.found++; const f = a.findings[i];
    if (f.origin === e.origin) t.originRight++; if (f.correct_it === e.correct_it) t.correctionAgrees++;
    return { defect: e.defect, found: true, finding: f, severity: e.severity, correct_it: e.correct_it };
  });
  const extra = (a.findings as any[]).filter((_, i) => !used.has(i)); t.unmatchedFindings += extra.length;
  if (!expected.length) { t.cleanRegions++; if (extra.some((f) => f.severity !== 'minor' || f.correct_it === 'yes')) t.cleanWithFalseAlarm++; }
  out.push({ id: v.id, stage: v.stage, region: g.name, result: a.result, limitations: a.limitations, checked, unmatched: extra });
}
writeFileSync(path.join(DIR, 'scores.json'), JSON.stringify({ total, regions: out }, null, 1));
console.log(JSON.stringify(total, null, 1));
