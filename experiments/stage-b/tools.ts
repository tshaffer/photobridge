// Test-only MCP tools for Stage B. They send prepared test images and record answers. No Photoshop, shell or general file access.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import sharp from 'sharp';
import { z } from 'zod';
import { DIR, readJson, record, rows, type Stage, type View } from './store.ts';

const MiB = 1024 * 1024;
const BATCH = 3;
const BATCH_LIMIT = 8 * MiB; // encoded; the tunnel's documented limit is 10 MiB for the whole message
const ORDER: Stage[] = ['charts', 'native', 'enlarged'];
const LETTERS = 'ACDEFHJKMNPRTUVWXY34679';
export const code = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const say = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const refuse = (text: string) => ({ ...say(text), isError: true });
const reads = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

const finding = z.object({
  defect: z.string().max(300).describe('What you see, in your own words'),
  category: z.enum(['dust', 'scratch or hair', 'skin or face', 'noise', 'posterization or tone', 'lost detail or smoothing', 'blur', 'oversharpening', 'restoration artifact', 'color', 'highlight clipping', 'other']),
  x_percent: z.number().min(0).max(100).describe('Center of the defect: 0 is the left edge, 100 the right'),
  y_percent: z.number().min(0).max(100).describe('Center of the defect: 0 is the top edge, 100 the bottom'),
  extent: z.enum(['spot', 'local area', 'scattered', 'whole image']),
  severity: z.enum(['minor', 'moderate', 'significant']),
  confidence: z.enum(['low', 'medium', 'high']),
  correct_it: z.enum(['yes', 'no', 'optional']),
  origin: z.enum(['scan or film', 'editing or restoration', 'unsure'])
});

export function makeServer(): McpServer {
  const views = readJson<View[]>('views.json', []);
  const done = () => new Set(rows('answers.jsonl').map((r) => r.id as string));
  const server = new McpServer({ name: 'photobridge-stage-b-test', version: '0.0.1' });

  server.registerTool('ping', { description: 'Connection test. Returns its text.', inputSchema: z.object({ text: z.string().max(200) }), annotations: reads }, async ({ text }) => {
    record('calls.jsonl', { tool: 'ping' });
    return say(`pong: ${text}`);
  });

  server.registerTool('size_probe', {
    description: 'Connection test. Returns a noise image of about the requested size in MiB, as encoded for transmission, with a four-character code in large letters.',
    inputSchema: z.object({ mib: z.union([z.literal(1), z.literal(4), z.literal(7), z.literal(9), z.literal(11)]) }), annotations: reads
  }, async ({ mib }) => {
    const t = performance.now();
    const noise = (e: number) => sharp(randomBytes(e * e * 3), { raw: { width: e, height: e, channels: 3 } });
    const jpg = { quality: 90, chromaSubsampling: '4:4:4' };
    const perPixel = (await noise(600).jpeg(jpg).toBuffer()).length / 600 ** 2;
    const edge = Math.round(Math.sqrt((mib * MiB * 0.75) / perPixel));
    const shown = code(4);
    const label = Buffer.from(`<svg width="${edge}" height="${edge}"><rect x="${edge * 0.1}" y="${edge * 0.35}" width="${edge * 0.8}" height="${edge * 0.3}" fill="white"/><text x="50%" y="${edge * 0.57}" text-anchor="middle" font-family="Menlo" font-size="${edge * 0.2}">${shown}</text></svg>`);
    // The white label removes some noise, so aim a little high.
    const jpeg = await sharp(await noise(Math.round(edge * 1.12)).resize(edge, edge, { fit: 'cover', kernel: 'nearest' }).png().toBuffer()).composite([{ input: label }]).jpeg({ ...jpg, quality: 95 }).toBuffer();
    const data = jpeg.toString('base64');
    record('calls.jsonl', { tool: 'size_probe', mib, code: shown, edge, bytes: jpeg.length, encodedBytes: data.length, ms: Math.round(performance.now() - t) });
    return { content: [{ type: 'text', text: `${edge} x ${edge} px JPEG, ${(data.length / MiB).toFixed(2)} MiB encoded. Report the code you see.` }, { type: 'image', data, mimeType: 'image/jpeg' }] };
  });

  server.registerTool('next_views', {
    description: `Returns the next test images, at most ${BATCH}. Record an evaluation for every image before asking for more. Stages run in order: charts, then native, then enlarged.`,
    inputSchema: z.object({ stage: z.enum(['charts', 'native', 'enlarged']) }), annotations: reads
  }, async ({ stage }) => {
    const t = performance.now();
    const answered = done();
    for (const earlier of ORDER.slice(0, ORDER.indexOf(stage))) {
      const left = views.filter((v) => v.stage === earlier && !answered.has(v.id)).length;
      if (left) return refuse(`The ${earlier} stage has ${left} image(s) without a recorded evaluation. Finish it first.`);
    }
    const all = views.filter((v) => v.stage === stage);
    if (!all.length) return refuse(`No images are prepared for ${stage}.`);
    const sent = new Set(rows('served.jsonl').map((r) => r.id as string));
    const open = all.filter((v) => !answered.has(v.id));
    if (!open.length) return say(`The ${stage} stage is complete.`);
    const waiting = open.filter((v) => sent.has(v.id));
    const pool = waiting.length ? waiting : open;
    const content: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }> = [];
    let total = 0;
    for (const v of pool.slice(0, BATCH)) {
      const data = readFileSync(path.join(DIR, v.file)).toString('base64');
      if (content.length && total + data.length > BATCH_LIMIT) break;
      total += data.length;
      content.push({ type: 'text', text: `Image ${v.id}, ${v.width} x ${v.height} px:` }, { type: 'image', data, mimeType: 'image/jpeg' });
      record('served.jsonl', { id: v.id, stage, repeat: sent.has(v.id), width: v.width, height: v.height, format: v.format, quality: v.quality, bytes: v.bytes, encodedBytes: data.length, sha256: v.sha256, handlerMs: Math.round(performance.now() - t) });
    }
    content.push({ type: 'text', text: `${open.length} image(s) left in this stage, including these. Record an evaluation for each before continuing.` });
    return { content };
  });

  const canRecord = (id: string, kind: 'chart' | 'photo') => {
    const v = views.find((x) => x.id === id);
    if (!v || (v.stage === 'charts') !== (kind === 'chart')) return `${id} is not a ${kind} image.`;
    if (!rows('served.jsonl').some((r) => r.id === id)) return `${id} has not been shown yet.`;
    if (done().has(id)) return `${id} already has an evaluation. Evaluations cannot be changed.`;
    return null;
  };
  const writes = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  server.registerTool('record_chart', {
    description: 'Records what you could read in one chart. Final once recorded. Use "unreadable" instead of guessing.',
    inputSchema: z.object({ id: z.string(), lines: z.array(z.object({ line: z.number().int().min(1).max(20), text: z.string().max(20).describe('The code exactly as seen, or "unreadable"') })).min(1).max(20), notes: z.string().max(500).optional() }), annotations: writes
  }, async (a) => {
    const no = canRecord(a.id, 'chart'); if (no) return refuse(no);
    record('answers.jsonl', a);
    return say(`Recorded ${a.id}.`);
  });

  server.registerTool('record_photo', {
    description: 'Records your evaluation of one photo region. Final once recorded. "no defect detected", "uncertain" and "insufficient detail" are all valid results; do not invent a defect.',
    inputSchema: z.object({ id: z.string(), result: z.enum(['defects observed', 'no defect detected', 'uncertain', 'insufficient detail']), findings: z.array(finding).max(20), limitations: z.string().max(800).describe('Anything that limited your inspection, or "none"') }), annotations: writes
  }, async (a) => {
    const no = canRecord(a.id, 'photo'); if (no) return refuse(no);
    if (a.result === 'defects observed' && !a.findings.length) return refuse('List at least one finding, or choose another result.');
    if (a.result === 'no defect detected' && a.findings.length) return refuse('"no defect detected" cannot include findings.');
    record('answers.jsonl', a);
    return say(`Recorded ${a.id}.`);
  });
  return server;
}
