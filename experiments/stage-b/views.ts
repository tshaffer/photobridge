import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Sharp } from 'sharp';
import { DIR, readJson, type Stage, type View } from './store.ts';
import { code } from './tools.ts';

export const QUALITY = 95;
export function shuffle<T>(a: T[]): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = randomInt(i + 1); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; }

/** Replaces a set of stages. Refuses once ChatGPT has answered anything, so results can't be mixed up. */
export async function saveViews(stages: Stage[], items: Array<{ stage: Stage; image: Sharp; source: Record<string, unknown> }>): Promise<View[]> {
  if (existsSync(path.join(DIR, 'answers.jsonl'))) throw new Error('Answers are already recorded. Move the private folder aside before preparing new images.');
  const all = readJson<View[]>('views.json', []);
  for (const v of all.filter((x) => stages.includes(x.stage))) rmSync(path.join(DIR, v.file), { force: true });
  const kept = all.filter((v) => !stages.includes(v.stage));
  const used = new Set(kept.map((v) => v.id));
  mkdirSync(path.join(DIR, 'views'), { recursive: true });
  const out: View[] = [];
  for (const { stage, image, source } of shuffle(items)) {
    let id = code(4); while (used.has(id)) id = code(4); used.add(id);
    const { data, info } = await image.jpeg({ quality: QUALITY, chromaSubsampling: '4:4:4' }).toBuffer({ resolveWithObject: true });
    const file = `views/${id}.jpg`; writeFileSync(path.join(DIR, file), data);
    out.push({ id, stage, file, width: info.width, height: info.height, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex'), format: 'JPEG 4:4:4', quality: QUALITY, source });
  }
  writeFileSync(path.join(DIR, 'views.json'), JSON.stringify([...kept, ...out], null, 1));
  return out;
}
