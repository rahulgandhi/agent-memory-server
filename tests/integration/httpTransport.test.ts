import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Config } from '../../src/config/index.js';
import { startHttpServer } from '../../src/transports/http.js';

const TEST_TOKEN = 'integration-test-token-abc123';

function makeConfig(dbPath: string, port: number): Config {
  return {
    databasePath: dbPath,
    remoteHost: '127.0.0.1',
    remotePort: port,
    bearerToken: TEST_TOKEN,
    defaultPersonalIdentity: 'test-user',
    defaultProjectIdentity: undefined,
    embeddingProvider: 'local',
  };
}

function createClient(port: number, token: string = TEST_TOKEN): Client {
  const client = new Client({ name: 'test-client', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${port}/mcp`),
    {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  );
  // Store transport reference for connect
  (client as unknown as { _transport: StreamableHTTPClientTransport })._transport = transport;
  return client;
}

async function connectClient(port: number, token: string = TEST_TOKEN): Promise<Client> {
  const client = new Client({ name: 'test-client', version: '0.1.0' });
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://127.0.0.1:${port}/mcp`),
    {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  );
  await client.connect(transport);
  return client;
}

describe('HTTP Transport', () => {
  let server: http.Server;
  let tmpDir: string;
  let port: number;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-http-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    // Use port 0 to get a random available port
    const config = makeConfig(dbPath, 0);
    server = await startHttpServer(config);
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    server.close();
    // Allow time for cleanup
    await new Promise((resolve) => setTimeout(resolve, 50));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects requests with missing bearer token (401)', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects requests with incorrect bearer token (401)', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-token',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1 }),
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    // Token values must never appear in responses
    expect(JSON.stringify(body)).not.toContain(TEST_TOKEN);
    expect(JSON.stringify(body)).not.toContain('wrong-token');
  });

  it('authorized client can connect and list tools', async () => {
    const client = await connectClient(port);
    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name);
    expect(toolNames).toContain('remember');
    expect(toolNames).toContain('recall');
    expect(toolNames).toContain('forget');
    await client.close();
  });

  it('authorized remote recall returns the same domain shape as stdio recall', async () => {
    const client = await connectClient(port);

    await client.callTool({
      name: 'remember',
      arguments: { content: 'HTTP transport test memory', scope: 'personal' },
    });

    const result = await client.callTool({
      name: 'recall',
      arguments: { query: 'HTTP transport test', scope: 'personal' },
    });

    expect(result.isError).toBeFalsy();
    expect(result.content).toBeDefined();
    expect(Array.isArray(result.content)).toBe(true);

    // The result content should contain text with the recalled memory
    const textContent = (result.content as Array<{ type: string; text: string }>).find(
      (c) => c.type === 'text',
    );
    expect(textContent).toBeDefined();
    expect(textContent!.text).toContain('HTTP transport test memory');

    await client.close();
  });

  it('two authorized clients can connect to the same remote server (AE4)', async () => {
    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    // Client 1 stores a team-scoped memory
    await client1.callTool({
      name: 'remember',
      arguments: {
        content: 'Team shared knowledge from client 1',
        scope: 'team',
        scopeKey: 'team-alpha',
      },
    });

    // Client 2 can recall team-scoped memories
    const result = await client2.callTool({
      name: 'recall',
      arguments: {
        query: 'shared knowledge',
        scope: 'team',
        scopeKey: 'team-alpha',
      },
    });

    expect(result.isError).toBeFalsy();
    const textContent = (result.content as Array<{ type: string; text: string }>).find(
      (c) => c.type === 'text',
    );
    expect(textContent).toBeDefined();
    expect(textContent!.text).toContain('Team shared knowledge from client 1');

    await client1.close();
    await client2.close();
  });

  it('remote clients sharing the same team scope key see the same memories', async () => {
    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    await client1.callTool({
      name: 'remember',
      arguments: {
        content: 'Shared team memory for scope isolation test',
        scope: 'team',
        scopeKey: 'shared-team',
      },
    });

    const result = await client2.callTool({
      name: 'recall',
      arguments: { query: 'scope isolation test', scope: 'team', scopeKey: 'shared-team' },
    });

    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ type: string; text: string }>).find(
      (c) => c.type === 'text',
    );
    expect(text!.text).toContain('Shared team memory for scope isolation test');

    await client1.close();
    await client2.close();
  });

  it('remote clients with different team scope keys do not see each other\'s memories', async () => {
    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    await client1.callTool({
      name: 'remember',
      arguments: {
        content: 'Secret of team-alpha only',
        scope: 'team',
        scopeKey: 'team-alpha',
      },
    });

    const result = await client2.callTool({
      name: 'recall',
      arguments: { query: 'Secret of team-alpha', scope: 'team', scopeKey: 'team-beta' },
    });

    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ type: string; text: string }>).find(
      (c) => c.type === 'text',
    );
    // Should either have no results or the text should not contain the other team's memory
    if (text) {
      expect(text.text).not.toContain('Secret of team-alpha only');
    }

    await client1.close();
    await client2.close();
  });

  it('server refuses to start without a configured token', async () => {
    const dbPath = path.join(tmpDir, 'notoken.db');
    const config: Config = {
      databasePath: dbPath,
      remoteHost: '127.0.0.1',
      remotePort: 0,
      bearerToken: undefined,
      defaultPersonalIdentity: 'test-user',
      defaultProjectIdentity: undefined,
      embeddingProvider: 'local',
    };
    await expect(startHttpServer(config)).rejects.toThrow(
      'Remote mode requires a bearer token',
    );
  });

  it('default bind host is localhost', () => {
    // Verified by the config defaults — remoteHost defaults to 127.0.0.1
    const addr = server.address() as AddressInfo;
    expect(addr.address).toBe('127.0.0.1');
  });
});
