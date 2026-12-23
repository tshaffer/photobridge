// The Stage D experimental service: its own process, separate from the tunnel client. Always behind the sign-in.
//   pnpm service
import { createServer, type Server } from 'node:http';
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, OAuthError, OAuthErrorCode, requireBearerAuth, type AuthInfo } from '@modelcontextprotocol/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { SCOPE, signIn, USER } from './signin.ts';
import { record } from './store.ts';
import { makeServer } from './tools.ts';

/** Names only, never values. */
export const keyNames = (env: NodeJS.ProcessEnv) => Object.keys(env).filter((n) => /^(CONTROL_PLANE|OPENAI)_|API_?KEY|SECRET/i.test(n));

export async function startService(o: { port: number; signin: boolean }): Promise<{ server: Server; url: string }> {
  const issuer = `http://127.0.0.1:${o.port}`, url = `${issuer}/mcp`;
  const mcp = createMcpHandler(makeServer);
  const signInPages = o.signin ? await signIn(issuer, url) : null;
  let gate: ReturnType<typeof requireBearerAuth> | null = null;
  if (o.signin) {
    const keys = createRemoteJWKSet(new URL(`${issuer}/jwks`), { timeoutDuration: 2000 });
    gate = requireBearerAuth({
      requiredScopes: [SCOPE], expectedResource: new URL(url), resourceMetadataUrl: `${new URL(url).origin}/.well-known/oauth-protected-resource/mcp`,
      verifier: { async verifyAccessToken(token): Promise<AuthInfo> {
        try {
          const { payload } = await jwtVerify(token, keys, { issuer, audience: url, subject: USER, algorithms: ['RS256'], requiredClaims: ['exp', 'sub', 'aud', 'iss'] });
          return { token, clientId: String(payload.client_id), scopes: String(payload.scope ?? '').split(' '), expiresAt: payload.exp!, resource: new URL(url) };
        } catch { throw new OAuthError(OAuthErrorCode.InvalidToken, 'Token not accepted'); }
      } }
    });
  }
  const node = toNodeHandler({ async fetch(request, options) {
    const { pathname } = new URL(request.url);
    if (gate && pathname === '/.well-known/oauth-protected-resource/mcp') return Response.json({ resource: url, authorization_servers: [issuer], scopes_supported: [SCOPE], bearer_methods_supported: ['header'] });
    if (pathname !== '/mcp') return new Response('Not found', { status: 404 });
    // Which MCP requests ChatGPT makes (initialize, tools/list, tools/call…), so a connector refresh can be seen in the log. Method names only.
    if (request.method === 'POST') { const m = await request.clone().json().catch(() => null); const ms = (Array.isArray(m) ? m : [m]).map((x) => x?.method ?? (x?.result ? 'response' : '?'));
      record('mcp.jsonl', { methods: ms, tool: (Array.isArray(m) ? null : m?.params?.name) ?? null, auth: !!request.headers.get('authorization') }); }
    if (!gate) return mcp.fetch(request, options);
    const auth = await gate(request);
    record('signin.jsonl', { step: 'mcp request', ok: !(auth instanceof Response) });
    return auth instanceof Response ? auth : mcp.fetch(request, { ...options, authInfo: auth });
  } });
  const okHost = localhostHostValidation(), okOrigin = localhostOriginValidation();
  const server = createServer((req, res) => {
    const start = performance.now();
    res.on('close', () => record('http.jsonl', { method: req.method, path: new URL(req.url ?? '/', url).pathname, status: res.statusCode, finished: res.writableFinished, ms: Math.round(performance.now() - start) }));
    if (!okHost(req, res)) return;
    void (async () => {
      // Sign-in pages do their own Origin check: a browser sends "Origin: null" after a redirect from ChatGPT.
      if (await signInPages?.(req, res)) return;
      if (okOrigin(req, res)) await node(req, res);
    })();
  });
  await new Promise<void>((r, no) => { server.once('error', no); server.listen(o.port, '127.0.0.1', r); });
  return { server, url };
}

if (import.meta.main) {
  const found = keyNames(process.env);
  if (found.length) { console.error(`Not started: this window has key variables set (${found.join(', ')}). Open a new Terminal window and try again.`); process.exit(1); }
  record('environment.jsonl', { variableNames: Object.keys(process.env).sort() });
  const port = Number(process.env.STAGE_D_PORT ?? 8765);
  const signin = !process.argv.includes('--no-signin'); // --no-signin only for local tests
  const { server, url } = await startService({ port, signin });
  console.log(`PhotoBridge Stage D service is running at ${url}, ${signin ? 'with sign-in' : 'WITHOUT sign-in (local test only)'}.\nNo tunnel key in its environment. Press Control-C to stop.`);
  process.on('SIGINT', () => { server.closeAllConnections(); server.close(); process.exit(0); });
}
