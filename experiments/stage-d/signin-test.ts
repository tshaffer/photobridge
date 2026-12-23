// Tests the pilot sign-in (step 4) on this Mac, without the tunnel: Ted's sign-in works, and unauthorized access is refused.
// Uses a private test folder and a random test passphrase that is never printed; Ted's own sign-in settings are not touched.
//   npx tsx signin-test.ts
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { generateKeyPair, SignJWT } from 'jose';
const HOME = process.env.HOME!, BASE = path.join(HOME, 'PhotoBridgeTrials/signin-tests');
rmSync(BASE, { recursive: true, force: true }); mkdirSync(BASE, { recursive: true });
process.env.STAGE_D_DIR = path.join(BASE, 'trials'); process.env.PB_SIGNIN_DIR = path.join(BASE, 'signin');
const store = await import('./signin-store.ts'), { startService } = await import('./service.ts');
let pass = 0, fail = 0; const check = (l: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${info !== '' ? `  (${String(info).slice(0, 300)})` : ''}`); };
const PASSPHRASE = randomBytes(18).toString('base64url'), REDIRECT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const A = 8811, B = 8812, base = (p: number) => `http://127.0.0.1:${p}`;
const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString(), redirect: 'manual' as const });
const register = (p: number, uris = [REDIRECT]) => fetch(`${base(p)}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: uris, client_name: 'test' }) });
/** One sign-in up to the Approve page. */
const authorize = async (p: number, client: string) => {
  const verifier = randomBytes(32).toString('base64url'), challenge = createHash('sha256').update(verifier).digest('base64url');
  const q = new URLSearchParams({ client_id: client, redirect_uri: REDIRECT, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 's1' });
  const r = await fetch(`${base(p)}/authorize?${q}`), html = await r.text();
  return { status: r.status, html, id: html.match(/name="id" value="([^"]+)"/)?.[1] ?? '', verifier };
};
const approve = (p: number, id: string, passphrase?: string) => fetch(`${base(p)}/approve`, form(passphrase === undefined ? { id } : { id, passphrase }));
const tokenFor = (p: number, client: string, code: string, verifier: string) => fetch(`${base(p)}/token`, form({ grant_type: 'authorization_code', code, client_id: client, redirect_uri: REDIRECT, code_verifier: verifier }));
const codeOf = (r: Response) => new URL(r.headers.get('location') ?? 'x:/').searchParams.get('code') ?? '';
/** A full sign-in; returns the token. */
const signIn = async (p: number, client: string) => { const a = await authorize(p, client); const r = await approve(p, a.id, PASSPHRASE); const t = await tokenFor(p, client, codeOf(r), a.verifier); return ((await t.json()) as any).access_token as string; };
const mcpWith = async (p: number, token?: string) => {
  const c = new Client({ name: 'signin-test', version: '0' });
  try { await c.connect(new StreamableHTTPClientTransport(new URL(`${base(p)}/mcp`), token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : {})); const t = await c.listTools(); await c.close(); return { ok: true, n: t.tools.length, names: t.tools.map((x) => x.name) }; }
  catch (e) { return { ok: false, n: 0, names: [] as string[], err: (e as Error).message }; }
};
const rawMcp = (p: number, token?: string) => fetch(`${base(p)}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });

let svc = await startService({ port: A, signin: true });

// Before a passphrase or open registration.
let r = await register(A); check('registration closed by default: refused', r.status === 403, `${r.status} ${await r.text()}`);
store.openRegistration(10);
r = await register(A, ['https://evil.example/cb']); check('registration open, but a redirect that is not ChatGPT\'s: refused', r.status === 400);
r = await register(A); const client = ((await r.json()) as any).client_id as string; check('registration open: ChatGPT connector registered', r.status === 201 && !!client);
let a = await authorize(A, client); check('no passphrase set yet: Approve page refuses to sign in', a.status === 503 && /No passphrase is set/.test(a.html));
store.setPassphrase(PASSPHRASE); store.closeRegistration();
r = await register(A); check('registration closed again: refused', r.status === 403);
check('sign-in folder and passphrase file readable only by Ted', (statSync(process.env.PB_SIGNIN_DIR!).mode & 0o077) === 0 && (statSync(path.join(process.env.PB_SIGNIN_DIR!, 'passphrase.json')).mode & 0o077) === 0);
let threw = false; try { store.setPassphrase('short'); } catch { threw = true; } check('a passphrase under 12 characters is refused', threw && store.checkPassphrase(PASSPHRASE));

// The Approve page.
a = await authorize(A, 'unknown-client'); check('unknown connector: refused', a.status === 400);
a = await authorize(A, client); check('Approve page asks for the passphrase and shows which connector', a.status === 200 && /type="password"/.test(a.html) && a.html.includes(client.slice(0, 8)) && /registered /.test(a.html));
r = await approve(A, a.id); check('Approve with no passphrase: refused, no code', r.status === 401 && !codeOf(r));
r = await approve(A, a.id, 'wrong-passphrase-123'); check('Approve with a wrong passphrase: refused, no code, tries left shown', r.status === 401 && !codeOf(r) && /tries left/.test(await r.text()));
r = await approve(A, a.id, PASSPHRASE); const code = codeOf(r); check('Approve with the passphrase: code issued, back to ChatGPT', r.status === 303 && !!code && r.headers.get('location')!.startsWith(REDIRECT));
r = await tokenFor(A, client, code, 'wrong-verifier-wrong-verifier-wrong-verifier-00'); check('token with a wrong PKCE verifier: refused', r.status === 400);
r = await tokenFor(A, client, code, a.verifier); check('the same code again (after a failed use): refused', r.status === 400);
const token = await signIn(A, client); check('full sign-in gives a token', !!token);
r = await tokenFor(A, client, 'reused', a.verifier); check('a made-up code: refused', r.status === 400);

// Tool calls.
let m = await mcpWith(A, token); check('your token: tools are listed, including delivery', m.ok && m.names.includes('deliver'), m.ok ? `${m.n} tools` : (m as any).err);
r = await rawMcp(A); check('no token: refused (401, with the sign-in challenge)', r.status === 401 && /resource_metadata/.test(r.headers.get('www-authenticate') ?? ''));
const { privateKey } = await generateKeyPair('RS256');
const forged = await new SignJWT({ scope: 'photobridge.stage-d', client_id: client }).setProtectedHeader({ alg: 'RS256', kid: 'stage-d' }).setIssuer(base(A)).setAudience(`${base(A)}/mcp`).setSubject('ted').setIssuedAt().setExpirationTime('4h').sign(privateKey);
r = await rawMcp(A, forged); check('a forged token (right claims, wrong key): refused', r.status === 401);
r = await rawMcp(A, `${token.slice(0, -4)}AAAA`); check('a tampered token: refused', r.status === 401);
const other = await startService({ port: B, signin: true }); const tokenB = await signIn(B, client);
r = await rawMcp(A, tokenB); check('a token issued for another address: refused', !!tokenB && r.status === 401);
other.server.closeAllConnections(); other.server.close();

// Expiry, restart, lockout.
process.env.PB_TOKEN_TTL = '2s'; const short = await signIn(A, client); delete process.env.PB_TOKEN_TTL;
r = await rawMcp(A, short); const fresh = r.status === 200; await new Promise((z) => setTimeout(z, 3500));
r = await rawMcp(A, short); check('an expired token: refused (it worked before expiring)', fresh && r.status === 401);
svc.server.closeAllConnections(); svc.server.close(); svc = await startService({ port: A, signin: true });
r = await rawMcp(A, token); check('after a restart, the old token is refused', r.status === 401);
const again = await signIn(A, client); m = await mcpWith(A, again); check('after a restart, the registered connector signs in again (ChatGPT keeps its client ID)', m.ok);
a = await authorize(A, client);
for (let i = 0; i < 5; i++) r = await approve(A, a.id, `wrong-${i}-passphrase`);
check('5 wrong passphrases: sign-in locks', r.status === 423);
const b = await authorize(A, client); check('   locked: Approve page refuses even to start', b.status === 423);
r = await approve(A, a.id, PASSPHRASE); check('   locked: even the right passphrase is refused', r.status === 423 && !codeOf(r));
svc.server.closeAllConnections(); svc.server.close(); svc = await startService({ port: A, signin: true });
check('a restart unlocks it', !!(await signIn(A, client)));
store.forgetClients(); svc.server.closeAllConnections(); svc.server.close(); svc = await startService({ port: A, signin: true });
a = await authorize(A, client); check('after "forget", the old connector is refused', a.status === 400);
svc.server.closeAllConnections(); svc.server.close();
rmSync(BASE, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed.`); process.exit(fail ? 1 : 0);
