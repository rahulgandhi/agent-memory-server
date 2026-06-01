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

describe('MCP Tools', () => {
  let db: Database.Database;
  let client: Client;
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-mcp-tools-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    const config = makeConfig(dbPath);
    const server = createTestMemoryServer({ db, config });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'test-client', version: '0.1.0' });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('remember tool', () => {
    it('stores a personal-scoped memory', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'I prefer dark mode in all editors',
          scope: 'personal',
          tags: ['preferences'],
        },
      });

      expect(result.isError).toBeFalsy();
      const memory = JSON.parse((result.content as Array<{ type: string; text: string }>)[0].text);
      expect(memory.content).toBe('I prefer dark mode in all editors');
      expect(memory.scope).toBe('personal');
      expect(memory.scopeKey).toBe('test-user');
      expect(memory.tags).toEqual(['preferences']);
      expect(memory.confidence).toBe(1.0);
      expect(memory.id).toBeDefined();
      expect(memory.createdAt).toBeDefined();
    });

    it('stores a project-scoped memory with explicit scopeKey', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'This project uses ESM modules',
          scope: 'project',
          scopeKey: 'my-project',
          tags: ['config'],
        },
      });

      expect(result.isError).toBeFalsy();
      const memory = JSON.parse((result.content as Array<{ type: string; text: string }>)[0].text);
      expect(memory.scope).toBe('project');
      expect(memory.scopeKey).toBe('my-project');
    });

    it('stores a team-scoped memory with explicit scopeKey', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'Team standup is at 9am',
          scope: 'team',
          scopeKey: 'engineering-team',
        },
      });

      expect(result.isError).toBeFalsy();
      const memory = JSON.parse((result.content as Array<{ type: string; text: string }>)[0].text);
      expect(memory.scope).toBe('team');
      expect(memory.scopeKey).toBe('engineering-team');
    });

    it('rejects project scope without scopeKey when no default is set', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'Some project fact',
          scope: 'project',
        },
      });

      expect(result.isError).toBe(true);
      const text = (result.content as Array<{ type: string; text: string }>)[0].text;
      expect(text).toContain('scope key');
    });

    it('rejects team scope without scopeKey', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'Some team fact',
          scope: 'team',
        },
      });

      expect(result.isError).toBe(true);
      const text = (result.content as Array<{ type: string; text: string }>)[0].text;
      expect(text).toContain('scope key');
    });
  });

  describe('recall tool', () => {
    it('returns structured results with scope, confidence, timestamps, and conflict metadata', async () => {
      await client.callTool({
        name: 'remember',
        arguments: {
          content: 'Use PostgreSQL for production databases',
          scope: 'project',
          scopeKey: 'proj-x',
          tags: ['database'],
        },
      });
      await client.callTool({
        name: 'remember',
        arguments: {
          content: 'SQLite is fine for development databases',
          scope: 'personal',
          tags: ['database'],
        },
      });

      const result = await client.callTool({
        name: 'recall',
        arguments: {
          query: 'PostgreSQL production databases',
          tags: ['database'],
        },
      });

      expect(result.isError).toBeFalsy();
      const results = JSON.parse((result.content as Array<{ type: string; text: string }>)[0].text);
      expect(results.length).toBeGreaterThanOrEqual(1);

      const first = results[0];
      expect(first.memory.scope).toBeDefined();
      expect(first.memory.scopeKey).toBeDefined();
      expect(first.memory.confidence).toBeDefined();
      expect(first.memory.createdAt).toBeDefined();
      expect(first.memory.updatedAt).toBeDefined();
      expect(first.relevanceScore).toBeGreaterThan(0);
      expect('conflictMarker' in first).toBe(true);
    });

    it('returns empty array when no memories match', async () => {
      const result = await client.callTool({
        name: 'recall',
        arguments: {
          query: 'something that does not exist',
          scope: 'personal',
        },
      });

      expect(result.isError).toBeFalsy();
      const results = JSON.parse((result.content as Array<{ type: string; text: string }>)[0].text);
      expect(results).toEqual([]);
    });
  });

  describe('forget tool', () => {
    it('removes a memory from future recall', async () => {
      const rememberResult = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'Secret: my password is hunter2',
          scope: 'personal',
        },
      });
      const memory = JSON.parse((rememberResult.content as Array<{ type: string; text: string }>)[0].text);

      const forgetResult = await client.callTool({
        name: 'forget',
        arguments: { id: memory.id },
      });

      expect(forgetResult.isError).toBeFalsy();
      const response = JSON.parse((forgetResult.content as Array<{ type: string; text: string }>)[0].text);
      expect(response.forgotten).toBe(true);
      expect(response.id).toBe(memory.id);

      // Verify it's no longer returned by recall
      const recallResult = await client.callTool({
        name: 'recall',
        arguments: { query: 'password' },
      });
      const recallResults = JSON.parse((recallResult.content as Array<{ type: string; text: string }>)[0].text);
      const found = recallResults.find((r: { memory: { id: string } }) => r.memory.id === memory.id);
      expect(found).toBeUndefined();
    });
  });

  describe('input validation', () => {
    it('rejects remember with empty content', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: '',
          scope: 'personal',
        },
      });

      expect(result.isError).toBe(true);
    });

    it('rejects remember with invalid scope', async () => {
      const result = await client.callTool({
        name: 'remember',
        arguments: {
          content: 'valid content',
          scope: 'invalid-scope',
        },
      });

      expect(result.isError).toBe(true);
    });

    it('rejects recall with empty query', async () => {
      const result = await client.callTool({
        name: 'recall',
        arguments: {
          query: '',
        },
      });

      expect(result.isError).toBe(true);
    });

    it('rejects forget with empty id', async () => {
      const result = await client.callTool({
        name: 'forget',
        arguments: {
          id: '',
        },
      });

      expect(result.isError).toBe(true);
    });
  });
});
