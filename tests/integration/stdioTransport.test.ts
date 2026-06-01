import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type Database from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations } from '../../src/storage/migrations.js';
import { createTestMemoryServer } from '../../src/mcp/server.js';
import type { Config } from '../../src/config/index.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

function makeConfig(dbPath: string): Config {
  return {
    databasePath: dbPath,
    remoteHost: '127.0.0.1',
    remotePort: 3100,
    defaultPersonalIdentity: 'test-user',
    defaultProjectIdentity: undefined,
    embeddingProvider: 'local',
  };
}

describe('Stdio Transport', () => {
  let db: Database.Database;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-stdio-test-'));
    db = openDatabase(path.join(tmpDir, 'test.db'));
    applyMigrations(db);
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('server initialises and serves tools via transport', async () => {
    const config = makeConfig(path.join(tmpDir, 'test.db'));
    const server = createTestMemoryServer({ db, config });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    await client.connect(clientTransport);

    // Verify tools are listed
    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name);
    expect(toolNames).toContain('remember');
    expect(toolNames).toContain('recall');
    expect(toolNames).toContain('forget');

    // Verify a tool can be called end-to-end
    const result = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Transport test memory',
        scope: 'personal',
      },
    });
    expect(result.isError).toBeFalsy();

    await client.close();
    await server.close();
  });

  it('does not write non-protocol output to stdout during initialisation', async () => {
    const config = makeConfig(path.join(tmpDir, 'test.db'));
    const server = createTestMemoryServer({ db, config });

    // Capture stdout writes
    const stdoutWrites: string[] = [];
    const originalWrite = process.stdout.write;
    process.stdout.write = function (chunk: string | Uint8Array, ...args: unknown[]) {
      const text = typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      stdoutWrites.push(text);
      return originalWrite.call(process.stdout, chunk, ...(args as [BufferEncoding?, ((err?: Error) => void)?]));
    } as typeof process.stdout.write;

    try {
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);

      const client = new Client({ name: 'test-client', version: '0.1.0' });
      await client.connect(clientTransport);

      // Filter out any MCP protocol JSON-RPC messages — those are expected
      const nonProtocol = stdoutWrites.filter((w) => {
        const trimmed = w.trim();
        if (trimmed.length === 0) return false;
        try {
          const parsed = JSON.parse(trimmed);
          return !parsed.jsonrpc;
        } catch {
          return true;
        }
      });

      expect(nonProtocol).toEqual([]);

      await client.close();
      await server.close();
    } finally {
      process.stdout.write = originalWrite;
    }
  });
});
