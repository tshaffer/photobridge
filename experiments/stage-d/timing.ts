// Splits a session's elapsed time from calls.jsonl: PhotoBridge processing (inside tool calls), ChatGPT (gaps between
// calls), and Ted (the gap after each waiting_for_ted call, by kind; it also holds ChatGPT's reply-writing and its
// thinking before the next call). Long gaps without a marker are listed as unexplained. Usage: npx tsx timing.ts <session> [--gap-minutes 30]
import { rows } from './store.ts';
const name = process.argv[2]; if (!name) throw new Error('usage: timing.ts <session>');
const breakMin = Number(process.argv[process.argv.indexOf('--gap-minutes') + 1]) || 30;
const r = rows('calls.jsonl').filter((x) => x.session === name);
const end = (x: any) => Date.parse(x.at), start = (x: any) => end(x) - x.ms;
const marked = r.some((x) => x.tool === 'waiting_for_ted');
const t: Record<string, number> = { processing: 0, chatgpt: 0, unexplained: 0, interruptions: 0 };
const add = (k: string, ms: number) => { t[k] = (t[k] ?? 0) + ms; };
r.forEach((x, i) => {
  add('processing', x.ms);
  const n = r[i + 1]; if (!n) return;
  const gap = start(n) - end(x);
  if (gap > breakMin * 60000) add('interruptions', gap);
  else if (x.tool === 'waiting_for_ted') add(`ted: ${x.args.kind}`, gap);
  else if (marked) add(gap > 120000 ? 'unexplained' : 'chatgpt', gap);
  // Without markers (ChatGPT didn't have the tool), infer: DustMagic after dustmagic_start, Ted after any gap over 30 s.
  else if (x.tool === 'dustmagic_start') add('ted: dustmagic (inferred)', gap);
  else if (gap > 30000) add('ted (inferred: gap over 30 s)', gap); else add('chatgpt', gap);
});
const total = Object.entries(t).filter(([k]) => k !== 'interruptions').reduce((a, [, v]) => a + v, 0);
const m = (ms: number) => `${(ms / 60000).toFixed(1)} min`;
console.log(`${name}: ${r.length} calls, editing time ${m(total)} (interruptions over ${breakMin} min excluded: ${m(t.interruptions)})`);
for (const [k, v] of Object.entries(t)) if (k !== 'interruptions' && v) console.log(`  ${k.padEnd(18)} ${m(v).padStart(9)}  ${Math.round((100 * v) / total)}%`);
