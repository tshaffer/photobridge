// E1b only: a throwaway sign-in service on this Mac. Keys, clients and codes live in memory and vanish when it stops.
// It shows whether ChatGPT can complete a sign-in through the tunnel. It is NOT a production design: it has no password.
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { record } from './store.ts';

export const SCOPE = 'photobridge.test', USER = 'ted-test';
const REDIRECTS = [/^https:\/\/chatgpt\.com\/connector_platform_oauth_redirect$/, /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]+$/];
const token = () => randomBytes(24).toString('base64url');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Returns a handler for the service's own server: the tunnel client only trusts sign-in pages at the same address. It answers false for paths that aren't its own. */
export async function signIn(issuer: string, audience: string): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<boolean>> {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'stage-b', alg: 'RS256', use: 'sig' };
  const clients = new Map<string, string[]>();
  const pending = new Map<string, { client: string; redirect: string; challenge: string; state: string; until: number }>();
  const codes = new Map<string, { client: string; redirect: string; challenge: string; until: number }>();

  const json = (res: ServerResponse, status: number, body: object) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const page = (res: ServerResponse, status: number, html: string) => {
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
    res.end(`<!doctype html><title>PhotoBridge test sign-in</title><body style="font:18px system-ui;max-width:34em;margin:4em auto">${html}`);
  };
  const body = async (req: IncomingMessage) => { let s = ''; for await (const c of req) { s += c; if (s.length > 20000) throw new Error('too large'); } return s; };

  const PATHS = ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/jwks', '/register', '/authorize', '/approve', '/token'];
  return async (req, res) => {
    const url = new URL(req.url ?? '/', issuer);
    if (!PATHS.includes(url.pathname)) return false;
    await answer(req, res, url);
    return true;
  };

  async function answer(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const step = `${req.method} ${url.pathname}`;
    try {
      if (step === 'GET /.well-known/oauth-authorization-server' || step === 'GET /.well-known/openid-configuration') {
        return json(res, 200, { issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, registration_endpoint: `${issuer}/register`, jwks_uri: `${issuer}/jwks`, scopes_supported: [SCOPE], response_types_supported: ['code'], grant_types_supported: ['authorization_code'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true });
      }
      if (step === 'GET /jwks') return json(res, 200, { keys: [jwk] });
      if (step === 'POST /register') {
        const b = JSON.parse(await body(req)) as { redirect_uris?: string[]; client_name?: string };
        const ok = Array.isArray(b.redirect_uris) && b.redirect_uris.length > 0 && b.redirect_uris.every((u) => REDIRECTS.some((r) => r.test(u)));
        record('signin.jsonl', { step, ok });
        if (!ok) return json(res, 400, { error: 'invalid_redirect_uri' });
        const id = token(); clients.set(id, b.redirect_uris!);
        return json(res, 201, { client_id: id, redirect_uris: b.redirect_uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'], client_name: b.client_name });
      }
      if (step === 'GET /authorize') {
        const q = url.searchParams, client = q.get('client_id') ?? '', redirect = q.get('redirect_uri') ?? '', challenge = q.get('code_challenge') ?? '';
        const ok = Boolean(clients.get(client)?.includes(redirect)) && q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' && challenge.length >= 43;
        record('signin.jsonl', { step, ok, resourceSent: q.has('resource'), resourceMatchesLocalAddress: q.get('resource') === audience });
        if (!ok) return page(res, 400, '<h1>This sign-in request is not valid</h1><p>Close this page and start again from ChatGPT.</p>');
        const id = token(); pending.set(id, { client, redirect, challenge, state: q.get('state') ?? '', until: Date.now() + 300_000 });
        return page(res, 200, `<h1>PhotoBridge test sign-in</h1><p>ChatGPT is asking to use the PhotoBridge <b>test</b> service on this Mac. Approve only if you just started this from ChatGPT.</p><p>After approval you return to <b>${esc(new URL(redirect).host)}</b>.</p><form method="post" action="/approve"><input type="hidden" name="id" value="${id}"><button style="font-size:1.1em;padding:.5em 1.5em">Approve</button></form>`);
      }
      if (step === 'POST /approve') {
        if (req.headers.origin && req.headers.origin !== issuer && req.headers.origin !== 'null') return page(res, 403, '<h1>Refused</h1>');
        const id = new URLSearchParams(await body(req)).get('id') ?? '', p = pending.get(id); pending.delete(id);
        record('signin.jsonl', { step, ok: Boolean(p) });
        if (!p || p.until < Date.now()) return page(res, 400, '<h1>This request has expired</h1><p>Start again from ChatGPT.</p>');
        const c = token(); codes.set(c, { client: p.client, redirect: p.redirect, challenge: p.challenge, until: Date.now() + 60_000 });
        const to = new URL(p.redirect); to.searchParams.set('code', c); to.searchParams.set('state', p.state); to.searchParams.set('iss', issuer);
        res.writeHead(303, { location: to.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); res.end(); return;
      }
      if (step === 'POST /token') {
        const f = new URLSearchParams(await body(req)), c = codes.get(f.get('code') ?? ''); codes.delete(f.get('code') ?? '');
        const ok = Boolean(c) && c!.until > Date.now() && f.get('grant_type') === 'authorization_code' && f.get('client_id') === c!.client && f.get('redirect_uri') === c!.redirect && createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') === c!.challenge;
        record('signin.jsonl', { step, ok, resourceSent: f.has('resource'), resourceMatchesLocalAddress: f.get('resource') === audience });
        if (!ok) return json(res, 400, { error: 'invalid_grant' });
        const access = await new SignJWT({ scope: SCOPE, client_id: c!.client }).setProtectedHeader({ alg: 'RS256', kid: 'stage-b' }).setIssuer(issuer).setAudience(audience).setSubject(USER).setIssuedAt().setExpirationTime('1h').sign(privateKey);
        return json(res, 200, { access_token: access, token_type: 'Bearer', expires_in: 3600, scope: SCOPE });
      }
      return json(res, 404, { error: 'not_found' });
    } catch { return json(res, 400, { error: 'invalid_request' }); }
  }
}
