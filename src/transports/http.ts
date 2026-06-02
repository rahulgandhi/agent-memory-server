import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Config } from '../config/index.js';
import { createMemoryServer } from '../mcp/server.js';
import { validateBearerToken } from './auth.js';

/**
 * Start the MCP server with Streamable HTTP transport.
 */
export async function startHttpServer(config: Config): Promise<http.Server> {
  const { bearerToken } = config;
  if (!bearerToken) {
    throw new Error('Remote mode requires a bearer token. Set AMS_TOKEN environment variable.');
  }

  // Track per-session transports and their associated server cleanups
  const sessions: Record<string, { transport: StreamableHTTPServerTransport; cleanup: () => void }> = {};

  if (config.remoteHost !== '127.0.0.1' && config.remoteHost !== 'localhost') {
    console.error(
      `WARNING: Binding to ${config.remoteHost} — the server will be accessible beyond localhost.`,
    );
  }

  const httpServer = http.createServer(async (req, res) => {
    // Auth gate: reject before any MCP handling
    if (!validateBearerToken(req, bearerToken)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    const method = req.method?.toUpperCase();

    if (method === 'POST') {
      await handlePost(req, res, config, sessions);
    } else if (method === 'GET') {
      await handleGet(req, res, sessions);
    } else if (method === 'DELETE') {
      await handleDelete(req, res, sessions);
    } else {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method not allowed' }));
    }
  });

  const shutdown = () => {
    console.error('Shutting down HTTP server…');
    for (const session of Object.values(sessions)) {
      session.transport.close().catch(() => {});
      session.cleanup();
    }
    httpServer.close();
  };

  process.on('SIGINT', () => { shutdown(); process.exit(0); });
  process.on('SIGTERM', () => { shutdown(); process.exit(0); });

  return new Promise((resolve, reject) => {
    httpServer.on('error', reject);
    httpServer.listen(config.remotePort, config.remoteHost, () => {
      console.error(`Agent Memory Server listening on http://${config.remoteHost}:${config.remotePort}`);
      resolve(httpServer);
    });
  });
}

type SessionMap = Record<string, { transport: StreamableHTTPServerTransport; cleanup: () => void }>;

async function handlePost(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  config: Config,
  sessions: SessionMap,
): Promise<void> {
  const body = await readBody(req);
  const parsed = JSON.parse(body);

  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  if (sessionId && sessions[sessionId]) {
    await sessions[sessionId].transport.handleRequest(req, res, parsed);
    return;
  }

  if (!sessionId && isInitializeRequest(parsed)) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        sessions[sid] = { transport, cleanup };
      },
    });

    transport.onclose = () => {
      const sid = transport.sessionId;
      if (sid && sessions[sid]) {
        sessions[sid].cleanup();
        delete sessions[sid];
      }
    };

    // Each session gets its own MCP server instance (sharing the same DB file via WAL)
    const { server: mcpServer, cleanup } = createMemoryServer(config);
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, parsed);
    return;
  }

  res.writeHead(400, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Bad Request: No valid session ID provided' }, id: null }));
}

async function handleGet(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  sessions: SessionMap,
): Promise<void> {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions[sessionId]) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid or missing session ID' }));
    return;
  }
  await sessions[sessionId].transport.handleRequest(req, res);
}

async function handleDelete(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  sessions: SessionMap,
): Promise<void> {
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions[sessionId]) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid or missing session ID' }));
    return;
  }
  await sessions[sessionId].transport.handleRequest(req, res);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
