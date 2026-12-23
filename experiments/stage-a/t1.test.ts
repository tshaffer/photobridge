// T1: TypeScript MCP server over stdio and HTTP, directly and through the tunnel client's local proxy.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { startHttp } from './http.ts';
import { connectHttp, startProxy, STDIO_COMMAND, stop } from './helpers.ts';
import { sha256 } from './tools.ts';

const protocol = (c: Client) => (c as unknown as { getNegotiatedProtocolVersion?: () => string }).getNegotiatedProtocolVersion?.() ?? 'n/a';

async function exercise(c: Client, label: string, sizes: Array<[number, number]> = [[1200, 85]]) {
  const tools = await c.listTools();
  assert.deepEqual(tools.tools.map((t) => t.name).sort(), ['ping', 'test_image']);
  assert.equal(tools.tools[0]!.annotations?.readOnlyHint, true);
  const pong = await c.callTool({ name: 'ping', arguments: { text: 'héllo' } });
  assert.equal((pong.content as Array<{ text: string }>)[0]!.text, 'pong: héllo');
  const bad = await c.callTool({ name: 'test_image', arguments: { edge: 1, quality: 80 } }).then((r) => Boolean(r.isError), () => true);
  assert.ok(bad, 'out-of-range input must be refused');
  for (const [edge, quality] of sizes) {
    const t = performance.now();
    const r = await c.callTool({ name: 'test_image', arguments: { edge, quality } });
    const [meta, image] = r.content as unknown as [{ text: string }, { data: string; mimeType: string }];
    const said = JSON.parse(meta.text) as { sha256: string; bytes: number };
    const got = Buffer.from(image.data, 'base64');
    assert.equal(sha256(got), said.sha256, 'image bytes must arrive unchanged');
    console.log(`${label}: protocol ${protocol(c)}; ${edge}px image, ${(got.length / 1048576).toFixed(2)} MiB (${(image.data.length / 1048576).toFixed(2)} MiB encoded) identical, ${Math.round(performance.now() - t)} ms`);
  }
}

test('stdio, direct', async () => {
  const [command, ...args] = STDIO_COMMAND.split(' ');
  const c = new Client({ name: 't', version: '0' });
  await c.connect(new StdioClientTransport({ command: command!, args }));
  try { await exercise(c, 'stdio direct'); } finally { await c.close(); }
});

test('HTTP, direct', async () => {
  const h = await startHttp();
  const c = await connectHttp(h.url);
  try { await exercise(c, 'http direct'); } finally { await c.close(); h.server.close(); }
});

test('stdio through the local proxy', async () => {
  const p = await startProxy(['--mcp-command', STDIO_COMMAND]);
  try { const c = await connectHttp(String(p.info.mcp_url)); await exercise(c, 'stdio via proxy', [[1200, 85], [2000, 90]]); await c.close(); } finally { await stop(p.child); }
});

test('HTTP through the local proxy', async () => {
  const h = await startHttp();
  const p = await startProxy(['--mcp-server-url', h.url]);
  try { const c = await connectHttp(String(p.info.mcp_url)); await exercise(c, 'http via proxy', [[1200, 85], [2000, 90]]); await c.close(); } finally { await stop(p.child); h.server.close(); }
});

test('an image over the 10 MiB message limit (reported, not required)', async () => {
  const h = await startHttp();
  const p = await startProxy(['--mcp-server-url', h.url]);
  const t = performance.now();
  try {
    const c = await connectHttp(String(p.info.mcp_url));
    const out = await c.callTool({ name: 'test_image', arguments: { edge: 2600, quality: 95 } }).then((r) => `arrived, ${JSON.stringify(r.content).length} characters`, (e: Error) => `refused: ${e.message.slice(0, 300)}`);
    console.log(`oversize via proxy: ${out} (${Math.round(performance.now() - t)} ms)`);
    const again = await c.callTool({ name: 'ping', arguments: { text: 'after' } });
    assert.ok(!again.isError, 'the connection must still work afterwards');
    await c.close();
  } finally { await stop(p.child); h.server.close(); }
});
