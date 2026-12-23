import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startService } from './service.ts';
const { server, url } = await startService({ port: 8799, signin: false });
const c = new Client({ name: 't', version: '0' }); await c.connect(new StreamableHTTPClientTransport(new URL(url)));
const tools = (await c.listTools()).tools.map((t) => t.name); console.log(tools.length, 'tools; has waiting_for_ted:', tools.includes('waiting_for_ted'));
console.log(JSON.stringify((await c.callTool({ name: 'waiting_for_ted', arguments: { kind: 'approval', about: 'test' } })).content));
await new Promise((r) => setTimeout(r, 3000));
console.log(JSON.stringify((await c.callTool({ name: 'session_status', arguments: {} })).isError ?? false));
await c.close(); server.close(); process.exit(0);
