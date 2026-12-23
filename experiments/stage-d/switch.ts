// Makes a prepared session the active one:  npx tsx switch.ts <session>
// Changes only active.json. Restart the service afterwards so that it loads the session.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TRIALS } from './store.ts';
const name = process.argv[2] ?? '';
const state = path.join(TRIALS, name, 'state.json');
if (!/^[\w-]+$/.test(name) || !existsSync(state)) { console.error(`No prepared session named "${name}". Nothing was changed.`); process.exit(1); }
const s = JSON.parse(readFileSync(state, 'utf-8'));
writeFileSync(path.join(TRIALS, 'active.json'), JSON.stringify({ session: name }));
console.log(`Active session is now ${name} (${s.stem}, ${s.phase} phase).`);
