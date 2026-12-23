// E7: does the tunnel client pass its runtime key to a stdio MCP server it starts?
// Uses the real `run` command with a DUMMY key and a fake control plane on 127.0.0.1.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { cleanEnv, scratch, STDIO_COMMAND, stop, TUNNEL, waitFor } from './helpers.ts';

const DUMMY = 'dummy-not-a-real-key-stage-a';
const KEY = 'CONTROL_PLANE_API_KEY';

async function run(o: { keyRef: string; env: Record<string, string>; command: string; report: string }) {
  let requests = 0;
  const fake = createServer((_q, s) => { requests++; s.statusCode = 503; s.end('{}'); });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const child = spawn(TUNNEL, ['run', '--control-plane.base-url', `http://127.0.0.1:${(fake.address() as AddressInfo).port}`, '--control-plane.tunnel-id', `tunnel_${'2'.repeat(32)}`,
    '--control-plane.api-key', o.keyRef, '--health.listen-addr', '127.0.0.1:0', '--mcp.command', o.command, '--log.format', 'json'],
    { env: cleanEnv({ XDG_CONFIG_HOME: path.dirname(o.report), ...o.env }), stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout!.on('data', (d) => (log += d)); child.stderr!.on('data', (d) => (log += d));
  try {
    const names = JSON.parse((await waitFor(o.report, child)).split('\n')[0]!) as string[];
    const ps = execFileSync('/bin/ps', ['eww', '-o', 'command=', '-p', String(child.pid)], { encoding: 'utf-8' });
    await new Promise((r) => setTimeout(r, 500));
    return { names, inPs: ps.includes(DUMMY), inLog: log.includes(DUMMY), requests };
  } catch (e) { throw new Error(`${(e as Error).message}\n${log.slice(-1500)}`); }
  finally { await stop(child); fake.close(); }
}

const report = () => path.join(scratch(), 'env.txt');

test('key in an environment variable (the prototype\'s setup)', async () => {
  const f = report();
  const r = await run({ keyRef: `env:${KEY}`, env: { [KEY]: DUMMY, STAGE_A_ENV_REPORT: f }, command: STDIO_COMMAND, report: f });
  console.log(`env key: child has the key variable: ${r.names.includes(KEY)}; visible to ps: ${r.inPs}; in log: ${r.inLog}; local control-plane requests: ${r.requests}`);
});

test('key in an environment variable, child started through env -i', async () => {
  const f = report();
  const r = await run({ keyRef: `env:${KEY}`, env: { [KEY]: DUMMY }, command: `/usr/bin/env -i PATH=/usr/bin:/bin STAGE_A_ENV_REPORT=${f} ${STDIO_COMMAND}`, report: f });
  console.log(`env key + env -i: child has the key variable: ${r.names.includes(KEY)}; child variables: ${r.names.join(', ')}`);
  assert.ok(!r.names.includes(KEY));
});

test('key in a private file reference', async () => {
  const f = report();
  const keyFile = path.join(scratch(), 'key'); writeFileSync(keyFile, DUMMY); chmodSync(keyFile, 0o600);
  const r = await run({ keyRef: `file:${keyFile}`, env: { STAGE_A_ENV_REPORT: f }, command: STDIO_COMMAND, report: f });
  console.log(`file key: child has the key variable: ${r.names.includes(KEY)}; visible to ps: ${r.inPs}; in log: ${r.inLog}`);
  assert.ok(!r.names.includes(KEY));
});
