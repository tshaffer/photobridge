// Rehearses Stage B on this Mac: separate processes, dummy key, no contact with OpenAI.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const HERE = import.meta.dirname, DUMMY = 'dummy-not-a-real-key-stage-b', TUNNEL = process.env.TUNNEL_CLIENT ?? `${process.env.HOME}/Downloads/photobridge-tunnel-client/tunnel-client`;
const dir = mkdtempSync(path.join(tmpdir(), 'photobridge-stage-b-')), PORT = 8775, URL_ = `http://127.0.0.1:${PORT}/mcp`;
for (const f of ['views.json', 'regions.json', 'views']) cpSync(path.join(HERE, 'private', f), path.join(dir, f), { recursive: true });
const base = { HARPOON_ALLOW_PLAINTEXT_HTTP: 'true', PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: process.env.TMPDIR ?? '/tmp', STAGE_B_DIR: dir, STAGE_B_PORT: String(PORT) };
const running = new Set<ChildProcess>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function start(cmd: string, args: string[], env: Record<string, string> = {}) { const c = spawn(cmd, args, { cwd: HERE, env: { ...base, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }); running.add(c); let log = ''; c.stdout!.on('data', (d) => (log += d)); c.stderr!.on('data', (d) => (log += d)); c.once('exit', () => running.delete(c)); return { c, log: () => log }; }
async function until(f: () => unknown, what: string, ms = 20000, log = () => '') { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return; await sleep(100); } throw new Error(`${what} did not happen\n${log().split('\n').filter((l) => !l.includes('[Fx]')).join('\n').slice(-2500)}`); }
async function stop(c: ChildProcess, sig: NodeJS.Signals = 'SIGINT') { if (c.exitCode !== null || c.signalCode) return; const gone = new Promise((r) => c.once('exit', r)); c.kill(sig); await Promise.race([gone, sleep(6000)]); if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL'); }
const service = async (...args: string[]) => { const s = start(process.execPath, ['--import', 'tsx', 'service.ts', ...args]); await until(() => s.log().includes('is running'), 'service start', 15000, s.log); return s; };
const client = async (url: string, token?: string) => { const c = new Client({ name: 'rehearsal', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url), token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : undefined)); return c; };
const proxy = async (...extra: string[]) => { const f = path.join(dir, `proxy-${randomBytes(3).toString('hex')}.json`); const p = start(TUNNEL, ['dev', 'proxy', '--url-file', f, '--duration', '2m', '--mcp-server-url', URL_, ...extra]); await until(() => existsSync(f) && readFileSync(f, 'utf-8').trim(), 'proxy start', 20000, p.log); return { ...p, url: String(JSON.parse(readFileSync(f, 'utf-8')).mcp_url) }; };
const text = (r: any) => r.content.filter((x: any) => x.type === 'text').map((x: any) => x.text).join('\n');
after(async () => { for (const c of running) await stop(c, 'SIGTERM'); rmSync(dir, { recursive: true, force: true }); });

test('the service refuses to start in a window that has the tunnel key', async () => {
  const s = start(process.execPath, ['--import', 'tsx', 'service.ts'], { CONTROL_PLANE_API_KEY: DUMMY });
  await until(() => s.c.exitCode !== null, 'exit'); assert.equal(s.c.exitCode, 1); assert.ok(!s.log().includes(DUMMY));
});

test('launcher: the separately started service never has the key, and the key file is deleted', async () => {
  const fake = createServer((_q, s) => { s.statusCode = 503; s.end('{}'); }); await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const profile = path.join(dir, 'profile.yaml'); writeFileSync(profile, `tunnel_id: "tunnel_${'2'.repeat(32)}"\n`);
  const s = await service();
  const t = start('/bin/zsh', ['start-tunnel.sh'], { STAGE_B_PROFILE: profile, STAGE_B_CONTROL_PLANE: `http://127.0.0.1:${(fake.address() as AddressInfo).port}` });
  await until(() => t.log().includes('Paste'), 'key prompt', 10000, t.log); t.c.stdin!.write(`${DUMMY}\n`);
  let pid = ''; await until(() => { try { pid = execFileSync('/usr/bin/pgrep', ['-P', String(t.c.pid), '-f', 'tunnel-client'], { encoding: 'utf-8' }).trim(); } catch { pid = ''; } return pid; }, 'tunnel client start', 15000, t.log);
  await sleep(1500);
  const ps = (p: string | number) => execFileSync('/bin/ps', ['eww', '-o', 'command=', '-p', String(p)], { encoding: 'utf-8' });
  assert.ok(!ps(s.c.pid!).includes(DUMMY), 'service'); assert.ok(!ps(s.c.pid!).includes('CONTROL_PLANE'), 'service names'); assert.ok(!ps(pid).includes(DUMMY), 'tunnel client command and environment');
  const keyFile = ps(pid).match(/file:(\S+)/)![1]!; assert.equal(readFileSync(keyFile, 'utf-8'), DUMMY);
  const names = JSON.parse(readFileSync(path.join(dir, 'environment.jsonl'), 'utf-8').trim().split('\n').at(-1)!).variableNames as string[]; assert.ok(!names.some((n) => /CONTROL_PLANE|OPENAI/.test(n)));
  t.c.kill('SIGINT'); t.c.kill('SIGTERM'); await until(() => !existsSync(keyFile), 'key file deletion', 45000, t.log);
  await until(() => { try { process.kill(Number(pid), 0); return false; } catch { return true; } }, 'tunnel client stop');
  assert.ok(!t.log().includes(DUMMY)); await stop(s.c); fake.close();
});

test('every step of the test works through the local proxy, in order', async () => {
  const s = await service(), p = await proxy(), c = await client(p.url);
  const call = (name: string, args: object = {}) => c.callTool({ name, arguments: args as Record<string, unknown> }) as Promise<any>;
  assert.equal(text(await call('ping', { text: 'hi' })), 'pong: hi');
  for (const mib of [1, 4, 7, 9]) { const r = await call('size_probe', { mib }); const got = r.content[1].data.length / 2 ** 20; console.log(`size_probe ${mib}: ${got.toFixed(2)} MiB`); assert.ok(Math.abs(got - mib) < mib * 0.12 + 0.1 && got < 9.8); }
  assert.ok((await call('next_views', { stage: 'native' })).isError, 'native waits for charts'); assert.ok((await call('next_views', { stage: 'enlarged' })).isError);
  const seen: string[] = [];
  for (const stage of ['charts', 'native', 'enlarged']) for (;;) {
    const t0 = performance.now(), r = await call('next_views', { stage }); if (text(r).includes('complete')) break;
    const ids = [...text(r).matchAll(/Image (\w{4}),/g)].map((m) => m[1]!), images = r.content.filter((x: any) => x.type === 'image');
    assert.ok(ids.length >= 1 && ids.length <= 3 && images.length === ids.length); const size = JSON.stringify(r).length / 2 ** 20; assert.ok(size < 9, `${size}`);
    assert.ok(!/DSC|TBatch|region|\b[abcd][1-4]\b/.test(text(r)), 'nothing hints at the source'); for (const i of images) assert.ok(!Buffer.from(i.data, 'base64').includes('DSC0'));
    console.log(`${stage}: ${ids.length} images, ${size.toFixed(2)} MiB, ${Math.round(performance.now() - t0)} ms`);
    if (seen.length === 0) { const again = await call('next_views', { stage }); assert.deepEqual([...text(again).matchAll(/Image (\w{4}),/g)].map((m) => m[1]), ids, 'same images until recorded'); }
    for (const id of ids) {
      const args = stage === 'charts' ? { id, lines: [{ line: 1, text: 'unreadable' }] } : { id, result: 'uncertain', findings: [], limitations: 'rehearsal' };
      const rec = stage === 'charts' ? 'record_chart' : 'record_photo';
      assert.ok(!(await call(rec, args)).isError); assert.ok((await call(rec, args)).isError, 'final once recorded'); seen.push(id);
    }
  }
  assert.equal(new Set(seen).size, 32); await c.close(); await stop(p.c, 'SIGTERM'); await stop(s.c);
  assert.match(execFileSync(process.execPath, ['--import', 'tsx', 'score.ts'], { cwd: HERE, env: base, encoding: 'utf-8' }), /"missed"/);
});

test('launcher: sign-in mode starts, and the wrong mode is refused', async () => {
  const profile = path.join(dir, 'profile.yaml'); writeFileSync(profile, `tunnel_id: "tunnel_${'2'.repeat(32)}"\n`);
  const s = await service('--signin'), env = { STAGE_B_PROFILE: profile, STAGE_B_CONTROL_PLANE: 'http://127.0.0.1:1' };
  const wrong = start('/bin/zsh', ['start-tunnel.sh'], env); await until(() => wrong.c.exitCode !== null, 'refusal', 10000, wrong.log); assert.equal(wrong.c.exitCode, 1); assert.match(wrong.log(), /Add --signin/);
  const t = start('/bin/zsh', ['start-tunnel.sh', '--signin'], env); await until(() => t.log().includes('Paste'), 'prompt', 10000, t.log); t.c.stdin!.write(`${DUMMY}\n`);
  await until(() => { try { return execFileSync('/usr/bin/pgrep', ['-P', String(t.c.pid), '-f', 'harpoon.allow-plaintext-http'], { encoding: 'utf-8' }).trim(); } catch { return ''; } }, 'tunnel client start', 15000, t.log);
  await sleep(2000); assert.ok(!t.log().includes('tunnel client stopped'), t.log());
  t.c.kill('SIGINT'); t.c.kill('SIGTERM'); await until(() => t.c.exitCode !== null || t.c.signalCode, 'stop', 45000, t.log); await stop(s.c);
});

test('sign-in: full flow works locally, and wrong requests are refused', async () => {
  const s = await service('--signin'), as = `http://127.0.0.1:${PORT}`;
  assert.equal((await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
  const reg = (u: string) => fetch(`${as}/register`, { method: 'POST', body: JSON.stringify({ redirect_uris: [u], client_name: 'x' }) });
  assert.equal((await reg('https://evil.test/cb')).status, 400);
  const redirect = 'https://chatgpt.com/connector/oauth/abc123', id = ((await (await reg(redirect)).json()) as any).client_id as string;
  const verifier = randomBytes(32).toString('base64url'), challenge = createHash('sha256').update(verifier).digest('base64url');
  const q = (o: object = {}) => new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: redirect, state: 'st', code_challenge: challenge, code_challenge_method: 'S256', resource: URL_, ...o } as any);
  assert.equal((await fetch(`${as}/authorize?${q({ redirect_uri: 'https://evil.test/cb' })}`)).status, 400);
  const approve = async () => { const html = await (await fetch(`${as}/authorize?${q()}`)).text(); const r = await fetch(`${as}/approve`, { method: 'POST', redirect: 'manual', headers: { origin: 'null' }, body: new URLSearchParams({ id: html.match(/value="([^"]+)"/)![1]! }) }); const to = new URL(r.headers.get('location')!); assert.equal(to.searchParams.get('state'), 'st'); assert.equal(to.searchParams.get('iss'), as); return to.searchParams.get('code')!; };
  const exchange = (code: string, v = verifier) => fetch(`${as}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: id, redirect_uri: redirect, code_verifier: v }) });
  assert.equal((await exchange(await approve(), 'wrong'.repeat(10))).status, 400);
  assert.equal((await fetch(`${as}/approve`, { method: 'POST', headers: { origin: 'https://evil.test' }, body: 'id=x' })).status, 403, 'foreign Origin refused');
  assert.equal((await fetch(URL_, { method: 'POST', headers: { origin: 'null', 'content-type': 'application/json' }, body: '{}' })).status, 403, 'MCP still refuses Origin null');
  const code = await approve(), token = ((await (await exchange(code)).json()) as any).access_token as string; assert.equal((await exchange(code)).status, 400, 'a code works once');
  const p = await proxy(), c = await client(p.url, token); assert.equal(text(await c.callTool({ name: 'ping', arguments: { text: 'in' } })), 'pong: in'); await c.close();
  assert.ok(!readFileSync(path.join(dir, 'signin.jsonl'), 'utf-8').includes(token));
  const none = await fetch(p.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' }); console.log(`via proxy without token: ${none.status}`); assert.equal(none.status, 401);
  for (const role of ['token-endpoint', 'registration-endpoint']) assert.match(p.log(), new RegExp(`harpoon host auto-registered.*role=${role}`), `${role} can be reached through the tunnel`); await stop(p.c, 'SIGTERM'); await stop(s.c);
});
