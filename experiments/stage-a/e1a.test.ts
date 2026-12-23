// E1a: the HTTP server accepts only a correct token for the allowed user. All keys and tokens are made here.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import { exportJWK, exportSPKI, generateKeyPair, SignJWT, UnsecuredJWT, type JWTPayload } from 'jose';
import { startHttp } from './http.ts';
import { connectHttp, startProxy, stop } from './helpers.ts';
import { calls } from './tools.ts';

const AUD = 'https://photobridge.test/mcp', USER = 'user-ted', SCOPE = 'photobridge';
const now = () => Math.floor(Date.now() / 1000);
let issuer = '', url = '', good: CryptoKey, other: CryptoKey, spki = '';
const servers: Array<{ close(): void }> = [];

before(async () => {
  const a = await generateKeyPair('RS256', { extractable: true }); const b = await generateKeyPair('RS256');
  good = a.privateKey; other = b.privateKey; spki = await exportSPKI(a.publicKey);
  const jwks = JSON.stringify({ keys: [{ ...(await exportJWK(a.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] });
  const idp = createServer((q, s) => {
    s.setHeader('content-type', 'application/json');
    if (q.url === '/jwks') s.end(jwks);
    else if (q.url?.startsWith('/.well-known/oauth-authorization-server')) s.end(JSON.stringify({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] }));
    else { s.statusCode = 404; s.end('{}'); }
  });
  await new Promise<void>((r) => idp.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;
  const h = await startHttp({ issuer, audience: AUD, jwksUrl: `${issuer}/jwks`, subject: USER, scope: SCOPE });
  url = h.url; servers.push(idp, h.server);
});
after(() => servers.forEach((s) => s.close()));

const claims = (over: JWTPayload = {}): JWTPayload => ({ iss: issuer, aud: AUD, sub: USER, scope: SCOPE, iat: now(), exp: now() + 300, ...over });
const sign = (c: JWTPayload, key = good) => new SignJWT(JSON.parse(JSON.stringify(c))).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).sign(key);
const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ping', arguments: { text: 'x' } } });
const call = (headers: Record<string, string> = {}, to = url) => fetch(to, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body });

test('a correct token runs the tool', async () => {
  const n = calls.count; const r = await call({ authorization: `Bearer ${await sign(claims())}` });
  assert.equal(r.status, 200); assert.match(await r.text(), /pong: x/); assert.equal(calls.count, n + 1);
});

const refused: Array<[string, () => Promise<string | null>, number]> = [
  ['no token', async () => null, 401],
  ['not a token', async () => 'Bearer nonsense', 401],
  ['wrong scheme', async () => `Basic ${await sign(claims())}`, 401],
  ['expired', async () => `Bearer ${await sign(claims({ iat: now() - 600, exp: now() - 60 }))}`, 401],
  ['no expiry', async () => `Bearer ${await sign(claims({ exp: undefined }))}`, 401],
  ['not valid yet', async () => `Bearer ${await sign(claims({ nbf: now() + 120 }))}`, 401],
  ['wrong issuer', async () => `Bearer ${await sign(claims({ iss: 'https://evil.test' }))}`, 401],
  ['wrong audience', async () => `Bearer ${await sign(claims({ aud: 'https://other.test/mcp' }))}`, 401],
  ['no audience', async () => `Bearer ${await sign(claims({ aud: undefined }))}`, 401],
  ['wrong user', async () => `Bearer ${await sign(claims({ sub: 'someone-else' }))}`, 401],
  ['no user', async () => `Bearer ${await sign(claims({ sub: undefined }))}`, 401],
  ['wrong scope', async () => `Bearer ${await sign(claims({ scope: 'email' }))}`, 403],
  ['no scope', async () => `Bearer ${await sign(claims({ scope: undefined }))}`, 403],
  ['signed by another key', async () => `Bearer ${await sign(claims(), other)}`, 401],
  ['unsigned (alg none)', async () => `Bearer ${new UnsecuredJWT(claims()).encode()}`, 401],
  ['public key used as a shared secret (HS256)', async () => `Bearer ${await new SignJWT(claims()).setProtectedHeader({ alg: 'HS256', kid: 'k1' }).sign(new TextEncoder().encode(spki))}`, 401],
  ['altered after signing', async () => { const [h, , s] = (await sign(claims({ sub: 'someone-else' }))).split('.'); return `Bearer ${h}.${Buffer.from(JSON.stringify(claims())).toString('base64url')}.${s}`; }, 401]
];
for (const [name, make, status] of refused) {
  test(`refused: ${name}`, async () => {
    const n = calls.count; const auth = await make(); const r = await call(auth ? { authorization: auth } : {});
    assert.equal(r.status, status); assert.match(r.headers.get('www-authenticate') ?? '', /resource_metadata=/);
    assert.equal(calls.count, n, 'no tool may run');
  });
}

test('refused: correct token in the address instead of the header', async () => {
  const n = calls.count; assert.equal((await call({}, `${url}?access_token=${await sign(claims())}`)).status, 401); assert.equal(calls.count, n);
});

test('refused: foreign Host or Origin, even with a correct token', async () => {
  const n = calls.count; const authorization = `Bearer ${await sign(claims())}`;
  for (const h of [{ host: 'evil.test' }, { origin: 'https://evil.test' }]) {
    const status = await new Promise((ok, no) => { const q = request(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization, ...h } }, (r) => { r.resume(); ok(r.statusCode); }); q.on('error', no); q.end(body); });
    assert.equal(status, 403);
  }
  assert.equal(calls.count, n);
});

test('refused: signing keys unreachable', async () => {
  const h = await startHttp({ issuer, audience: AUD, jwksUrl: 'http://127.0.0.1:1/jwks', subject: USER, scope: SCOPE });
  try { const n = calls.count; assert.equal((await call({ authorization: `Bearer ${await sign(claims())}` }, h.url)).status, 401); assert.equal(calls.count, n); } finally { h.server.close(); }
});

test('through the local proxy: correct token works, missing and wrong-user tokens do not', async () => {
  const p = await startProxy(['--mcp-server-url', url]);
  try {
    const to = String(p.info.mcp_url);
    const c = await connectHttp(to, await sign(claims()));
    assert.ok(!(await c.callTool({ name: 'ping', arguments: { text: 'x' } })).isError); await c.close();
    const n = calls.count;
    const none = await call({}, to); const wrong = await call({ authorization: `Bearer ${await sign(claims({ sub: 'someone-else' }))}` }, to);
    console.log(`via proxy: no token ${none.status}, wrong user ${wrong.status}, challenge passed on: ${Boolean(none.headers.get('www-authenticate'))}`);
    assert.ok(none.status !== 200 && wrong.status !== 200); assert.equal(calls.count, n);
  } finally { await stop(p.child); }
});
