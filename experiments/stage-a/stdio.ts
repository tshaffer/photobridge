import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { makeServer, recordEnvNames } from './tools.ts';
recordEnvNames();
serveStdio(makeServer);
