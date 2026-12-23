// Stage D records: append-only, in the trial folder. Nothing here is sent to ChatGPT.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const TRIALS = process.env.STAGE_D_DIR ?? path.join(homedir(), 'PhotoBridgeTrials', 'stage-d');
export const DIR = path.join(TRIALS, 'log');
mkdirSync(DIR, { recursive: true });
export const record = (name: string, row: object) => appendFileSync(path.join(DIR, name), `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`);
export const rows = (name: string): Array<Record<string, any>> => { const f = path.join(DIR, name); return existsSync(f) ? readFileSync(f, 'utf-8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
