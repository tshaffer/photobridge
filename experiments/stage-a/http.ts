import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, OAuthError, OAuthErrorCode, requireBearerAuth, type AuthInfo } from '@modelcontextprotocol/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { makeServer } from './tools.ts';

export interface AuthRules { issuer: string; audience: string; jwksUrl: string; subject: string; scope: string }

export function gateFor(rules: AuthRules) {
  const keys = createRemoteJWKSet(new URL(rules.jwksUrl), { timeoutDuration: 2000 });
  return requireBearerAuth({
    requiredScopes: [rules.scope],
    expectedResource: new URL(rules.audience),
    resourceMetadataUrl: `${new URL(rules.audience).origin}/.well-known/oauth-protected-resource/mcp`,
    verifier: {
      async verifyAccessToken(token: string): Promise<AuthInfo> {
        try {
          const { payload } = await jwtVerify(token, keys, { issuer: rules.issuer, audience: rules.audience, algorithms: ['RS256'], requiredClaims: ['exp', 'sub', 'aud', 'iss'] });
          if (payload.sub !== rules.subject) throw new Error('subject not allowed');
          return { token, clientId: String(payload.client_id ?? 'unknown'), scopes: String(payload.scope ?? '').split(' ').filter(Boolean), expiresAt: payload.exp!, resource: new URL(rules.audience) };
        } catch {
          // One answer for every reason, so a caller learns nothing about which check failed.
          throw new OAuthError(OAuthErrorCode.InvalidToken, 'Token not accepted');
        }
      }
    }
  });
}

export async function startHttp(rules?: AuthRules): Promise<{ server: Server; url: string }> {
  const mcp = createMcpHandler(makeServer);
  const gate = rules ? gateFor(rules) : null;
  const node = toNodeHandler({
    async fetch(request, options) {
      const { pathname } = new URL(request.url);
      // RFC 9728 discovery document: public by design, and required by the tunnel client before it is ready.
      if (rules && pathname === '/.well-known/oauth-protected-resource/mcp') {
        return Response.json({ resource: rules.audience, authorization_servers: [rules.issuer], scopes_supported: [rules.scope], bearer_methods_supported: ['header'] });
      }
      if (pathname !== '/mcp') return new Response('Not found', { status: 404 });
      if (!gate) return mcp.fetch(request, options);
      const auth = await gate(request);
      return auth instanceof Response ? auth : mcp.fetch(request, { ...options, authInfo: auth });
    }
  });
  const okHost = localhostHostValidation();
  const okOrigin = localhostOriginValidation();
  const server = createServer((req, res) => {
    if (!okHost(req, res) || !okOrigin(req, res)) return;
    void node(req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp` };
}
