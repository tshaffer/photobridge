import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

export const HERE = import.meta.dirname;
export const TUNNEL = process.env.TUNNEL_CLIENT ?? path.join(homedir(), 'Downloads/photobridge-tunnel-client/tunnel-client');
export const STDIO_COMMAND = `${process.execPath} ${path.join(HERE, 'node_modules/tsx/dist/cli.mjs')} ${path.join(HERE, 'stdio.ts')}`;
export const scratch = () => mkdtempSync(path.join(tmpdir(), 'photobridge-stage-a-'));
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A clean environment: nothing from the shell except what programs need to start. */
export const cleanEnv = (extra: Record<string, string> = {}) => ({ PATH: process.env.PATH!, HOME: process.env.HOME!, TMPDIR: process.env.TMPDIR ?? '/tmp', ...extra });

export async function waitFor(file: string, child: ChildProcess, ms = 20000): Promise<string> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (existsSync(file)) { const t = readFileSync(file, 'utf-8').trim(); if (t) return t; }
    if (child.exitCode !== null) throw new Error(`exited ${child.exitCode}`);
    await sleep(100);
  }
  throw new Error(`no ${path.basename(file)} after ${ms} ms`);
}

export async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode) return;
  const gone = new Promise((r) => child.once('exit', r));
  child.kill('SIGTERM');
  if ((await Promise.race([gone.then(() => 'ok'), sleep(5000)])) !== 'ok') { child.kill('SIGKILL'); await gone; }
}

/** The tunnel client's local control plane. Nothing leaves this Mac. */
export async function startProxy(args: string[], env: Record<string, string> = {}): Promise<{ child: ChildProcess; info: Record<string, unknown>; log: () => string }> {
  const dir = scratch();
  const file = path.join(dir, 'proxy.json');
  let log = '';
  const child = spawn(TUNNEL, ['dev', 'proxy', '--url-file', file, '--duration', '2m', ...args], { env: cleanEnv(env), stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout!.on('data', (d) => (log += d));
  child.stderr!.on('data', (d) => (log += d));
  try { return { child, info: JSON.parse(await waitFor(file, child)), log: () => log }; }
  catch (e) { await stop(child); throw new Error(`${(e as Error).message}\n${log.slice(-3000)}`); }
}

export async function connectHttp(url: string, token?: string): Promise<Client> {
  const client = new Client({ name: 'stage-a-test', version: '0.0.1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : undefined));
  return client;
}
