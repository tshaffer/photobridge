// The sign-in on this Mac (proven in E1b; strengthened for the pilot, step 4, 2026-12-20). Keys and codes live in memory and
// vanish when it stops, so stopping the service cancels every token. Registered connectors (public IDs and their ChatGPT
// redirect addresses, no secrets) are kept in signin-store.ts's private folder, because ChatGPT keeps using its client ID.
// Registration is closed unless Ted opens it (pnpm signin open); Approve needs Ted's passphrase; 5 wrong ones lock it until restart.
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { record } from './store.ts';
import { checkPassphrase, hasPassphrase, loadClients, registrationOpenUntil, saveClients as storeClients } from './signin-store.ts';

export const SCOPE = 'photobridge.stage-d', USER = 'ted';
const REDIRECTS = [/^https:\/\/chatgpt\.com\/connector_platform_oauth_redirect$/, /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]+$/];
const token = () => randomBytes(24).toString('base64url');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Returns a handler for the service's own server: the tunnel client only trusts sign-in pages at the same address. It answers false for paths that aren't its own. */
export async function signIn(issuer: string, audience: string): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<boolean>> {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'stage-d', alg: 'RS256', use: 'sig' };
  const clients = loadClients();
  for (const [, c] of clients) if (!c.uris.every((u) => REDIRECTS.some((r) => r.test(u)))) throw new Error('the registered connectors include a redirect address that is not ChatGPT\'s');
  const saveClients = () => storeClients(clients);
  let wrong = 0; const LOCK_AFTER = 5;
  const pending = new Map<string, { client: string; redirect: string; challenge: string; state: string; until: number }>();
  const approvePage = (id: string, p: { client: string; redirect: string }, note = '') => { const c = clients.get(p.client);
    return `<h1>PhotoBridge sign-in</h1><p>ChatGPT is asking to use the PhotoBridge service on this Mac, which edits pictures in Photoshop and can deliver finished files to Tedography. <b>Approve only if you started this from ChatGPT just now.</b></p><p>Connector <code>${esc(p.client.slice(0, 8))}…</code>, registered ${c?.registeredAt ? esc(new Date(c.registeredAt).toLocaleString()) : 'before registration dates were kept'}. You return to <b>${esc(new URL(p.redirect).host)}</b>.</p>${note}<form method="post" action="/approve"><input type="hidden" name="id" value="${id}"><p><label>Passphrase <input type="password" name="passphrase" autocomplete="current-password" autofocus required style="font-size:1em"></label></p><button style="font-size:1.1em;padding:.5em 1.5em">Approve</button></form>`; };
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
        const open = registrationOpenUntil() > Date.now();
        const ok = Array.isArray(b.redirect_uris) && b.redirect_uris.length > 0 && b.redirect_uris.every((u) => REDIRECTS.some((r) => r.test(u)));
        record('signin.jsonl', { step, ok: ok && open, registrationOpen: open });
        if (!open) return json(res, 403, { error: 'access_denied', error_description: 'Registration of new connectors is closed. On the Mac, run: pnpm signin open' });
        if (!ok) return json(res, 400, { error: 'invalid_redirect_uri' });
        const id = token(); clients.set(id, { uris: b.redirect_uris!, registeredAt: new Date().toISOString() }); saveClients();
        return json(res, 201, { client_id: id, redirect_uris: b.redirect_uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'], client_name: b.client_name });
      }
      if (step === 'GET /authorize') {
        const q = url.searchParams, client = q.get('client_id') ?? '', redirect = q.get('redirect_uri') ?? '', challenge = q.get('code_challenge') ?? '';
        const ok = Boolean(clients.get(client)?.uris.includes(redirect)) && q.get('response_type') === 'code' && q.get('code_challenge_method') === 'S256' && challenge.length >= 43;
        record('signin.jsonl', { step, ok, resourceSent: q.has('resource'), resourceMatchesLocalAddress: q.get('resource') === audience });
        if (!ok) return page(res, 400, '<h1>This sign-in request is not valid</h1><p>Close this page and start again from ChatGPT.</p>');
        if (!hasPassphrase()) return page(res, 503, '<h1>No passphrase is set</h1><p>On the Mac, run <code>pnpm signin passphrase</code> in the PhotoBridge folder, then start again from ChatGPT.</p>');
        if (wrong >= LOCK_AFTER) return page(res, 423, '<h1>Sign-in is locked</h1><p>Too many wrong passphrases. Restart the PhotoBridge service to unlock it.</p>');
        const id = token(); pending.set(id, { client, redirect, challenge, state: q.get('state') ?? '', until: Date.now() + 300_000 });
        return page(res, 200, approvePage(id, { client, redirect }));
      }
      if (step === 'POST /approve') {
        if (req.headers.origin && req.headers.origin !== issuer && req.headers.origin !== 'null') return page(res, 403, '<h1>Refused</h1>');
        const form = new URLSearchParams(await body(req)), id = form.get('id') ?? '', p = pending.get(id);
        if (wrong >= LOCK_AFTER) { pending.delete(id); record('signin.jsonl', { step, ok: false, locked: true }); return page(res, 423, '<h1>Sign-in is locked</h1><p>Too many wrong passphrases. Restart the PhotoBridge service to unlock it.</p>'); }
        if (!p || p.until < Date.now()) { pending.delete(id); record('signin.jsonl', { step, ok: false }); return page(res, 400, '<h1>This request has expired</h1><p>Start again from ChatGPT.</p>'); }
        if (!checkPassphrase(form.get('passphrase') ?? '')) {
          wrong++; record('signin.jsonl', { step, ok: false, wrongPassphrase: wrong }); // the passphrase itself is never recorded
          if (wrong >= LOCK_AFTER) { pending.delete(id); return page(res, 423, '<h1>Sign-in is locked</h1><p>Too many wrong passphrases. Restart the PhotoBridge service to unlock it.</p>'); }
          return page(res, 401, approvePage(id, p, `<p style="color:#b00"><b>Wrong passphrase.</b> ${LOCK_AFTER - wrong} ${LOCK_AFTER - wrong === 1 ? 'try' : 'tries'} left before sign-in locks.</p>`));
        }
        pending.delete(id); record('signin.jsonl', { step, ok: true });
        const c = token(); codes.set(c, { client: p.client, redirect: p.redirect, challenge: p.challenge, until: Date.now() + 60_000 });
        const to = new URL(p.redirect); to.searchParams.set('code', c); to.searchParams.set('state', p.state); to.searchParams.set('iss', issuer);
        res.writeHead(303, { location: to.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); res.end(); return;
      }
      if (step === 'POST /token') {
        const f = new URLSearchParams(await body(req)), c = codes.get(f.get('code') ?? ''); codes.delete(f.get('code') ?? '');
        const ok = Boolean(c) && c!.until > Date.now() && f.get('grant_type') === 'authorization_code' && f.get('client_id') === c!.client && f.get('redirect_uri') === c!.redirect && createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') === c!.challenge;
        record('signin.jsonl', { step, ok, resourceSent: f.has('resource'), resourceMatchesLocalAddress: f.get('resource') === audience });
        if (!ok) return json(res, 400, { error: 'invalid_grant' });
        const access = await new SignJWT({ scope: SCOPE, client_id: c!.client }).setProtectedHeader({ alg: 'RS256', kid: 'stage-d' }).setIssuer(issuer).setAudience(audience).setSubject(USER).setIssuedAt().setExpirationTime(process.env.PB_TOKEN_TTL ?? '4h') /* PB_TOKEN_TTL: tests only */.sign(privateKey);
        return json(res, 200, { access_token: access, token_type: 'Bearer', expires_in: 14400, scope: SCOPE });
      }
      return json(res, 404, { error: 'not_found' });
    } catch { return json(res, 400, { error: 'invalid_request' }); }
  }
}
