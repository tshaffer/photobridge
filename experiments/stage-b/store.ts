// Private test data and append-only records. Nothing here is ever sent except through a view's image.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const DIR = process.env.STAGE_B_DIR ?? path.join(import.meta.dirname, 'private');
export type Stage = 'charts' | 'native' | 'enlarged';
export interface View { id: string; stage: Stage; file: string; width: number; height: number; bytes: number; sha256: string; format: string; quality: number; source: Record<string, unknown>; }

mkdirSync(DIR, { recursive: true });
export const readJson = <T>(name: string, fallback: T): T => { const f = path.join(DIR, name); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf-8')) : fallback; };
export const record = (name: string, row: object) => appendFileSync(path.join(DIR, name), `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`);
export const rows = (name: string): Array<Record<string, any>> => { const f = path.join(DIR, name); return existsSync(f) ? readFileSync(f, 'utf-8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
