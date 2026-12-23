// Test-only MCP tools for Phase 1, Stage A. No Photoshop, file or shell access.
import { randomBytes, createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/server';
import sharp from 'sharp';
import { z } from 'zod';

export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** Counts tool handlers that actually ran, so a refusal can be proved to run nothing. */
export const calls = { count: 0 };

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

export function makeServer(): McpServer {
  const server = new McpServer({ name: 'photobridge-stage-a', version: '0.0.1' });
  server.registerTool('ping', { description: 'Returns its text.', inputSchema: z.object({ text: z.string().max(200) }), annotations: readOnly }, async ({ text }) => {
    calls.count++;
    return { content: [{ type: 'text', text: `pong: ${text}` }] };
  });
  server.registerTool(
    'test_image',
    { description: 'Returns a random-noise JPEG and its SHA-256.', inputSchema: z.object({ edge: z.number().int().min(16).max(4000), quality: z.number().int().min(1).max(100) }), annotations: readOnly },
    async ({ edge, quality }) => {
      calls.count++;
      const jpeg = await sharp(randomBytes(edge * edge * 3), { raw: { width: edge, height: edge, channels: 3 } }).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer();
      return { content: [{ type: 'text', text: JSON.stringify({ sha256: sha256(jpeg), bytes: jpeg.length, edge }) }, { type: 'image', data: jpeg.toString('base64'), mimeType: 'image/jpeg' }] };
    }
  );
  return server;
}

/** Appends variable NAMES only, never values. */
export function recordEnvNames(): void {
  const file = process.env.STAGE_A_ENV_REPORT;
  if (file) appendFileSync(file, `${JSON.stringify(Object.keys(process.env).sort())}\n`);
}
