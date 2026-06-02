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

type TextContent = Array<{ type: string; text: string }>;

function makeConfig(dbPath: string, overrides?: Partial<Config>): Config {
  return {
    databasePath: dbPath,
    remoteHost: '127.0.0.1',
    remotePort: 3100,
    defaultPersonalIdentity: 'test-user',
    defaultProjectIdentity: undefined,
    embeddingProvider: 'local',
    ...overrides,
  };
}

async function setupClientServer(dbPath: string, overrides?: Partial<Config>) {
  const db = openDatabase(dbPath);
  applyMigrations(db);
  const config = makeConfig(dbPath, overrides);
  const server = createTestMemoryServer({ db, config });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'e2e-test-client', version: '0.1.0' });
  await client.connect(clientTransport);
  return { db, client, server };
}

describe('E2E: Personal, Project, and Team memory workflow', () => {
  let db: Database.Database;
  let client: Client;
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-e2e-workflow-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const result = await setupClientServer(dbPath);
    db = result.db;
    client = result.client;
  });

  afterEach(async () => {
    await client.close();
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('AE1: stores a project memory and recalls it through a new client connection with correct shape', async () => {
    // Store via first client
    const rememberResult = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Always run migrations before deploying to staging',
        scope: 'project',
        scopeKey: 'deploy-service',
        tags: ['deployment', 'staging'],
      },
    });

    expect(rememberResult.isError).toBeFalsy();
    const stored = JSON.parse((rememberResult.content as TextContent)[0].text);
    expect(stored.scope).toBe('project');
    expect(stored.scopeKey).toBe('deploy-service');
    expect(stored.confidence).toBe(1.0);
    expect(stored.createdAt).toBeDefined();
    expect(stored.updatedAt).toBeDefined();
    expect(stored.id).toBeDefined();

    // Create a second client connected to the same database
    const [clientTransport2, serverTransport2] = InMemoryTransport.createLinkedPair();
    const config2 = makeConfig(path.join(tmpDir, 'test.db'));
    const server2 = createTestMemoryServer({ db, config: config2 });
    await server2.connect(serverTransport2);
    const client2 = new Client({ name: 'e2e-test-client-2', version: '0.1.0' });
    await client2.connect(clientTransport2);

    // Recall through the second client
    const recallResult = await client2.callTool({
      name: 'recall',
      arguments: {
        query: 'migrations staging deploy',
        scope: 'project',
        scopeKey: 'deploy-service',
      },
    });

    expect(recallResult.isError).toBeFalsy();
    const results = JSON.parse((recallResult.content as TextContent)[0].text);
    expect(results.length).toBeGreaterThanOrEqual(1);

    const found = results.find((r: { memory: { id: string } }) => r.memory.id === stored.id);
    expect(found).toBeDefined();
    expect(found.memory.scope).toBe('project');
    expect(found.memory.scopeKey).toBe('deploy-service');
    expect(found.memory.confidence).toBeGreaterThan(0.99);
    expect(found.memory.createdAt).toBeDefined();
    expect(found.memory.updatedAt).toBeDefined();
    expect(found.relevanceScore).toBeGreaterThan(0);

    await client2.close();
  });

  it('AE5: forgets a memory and verifies subsequent recall does not return it', async () => {
    // Store a memory
    const rememberResult = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Temporary credential for staging: expires tomorrow',
        scope: 'personal',
        tags: ['credentials'],
      },
    });

    const stored = JSON.parse((rememberResult.content as TextContent)[0].text);

    // Verify it can be recalled
    const recallBefore = await client.callTool({
      name: 'recall',
      arguments: { query: 'staging credential', scope: 'personal' },
    });
    const beforeResults = JSON.parse((recallBefore.content as TextContent)[0].text);
    expect(beforeResults.some((r: { memory: { id: string } }) => r.memory.id === stored.id)).toBe(true);

    // Forget it
    const forgetResult = await client.callTool({
      name: 'forget',
      arguments: { id: stored.id },
    });
    expect(forgetResult.isError).toBeFalsy();

    // Verify recall no longer returns it
    const recallAfter = await client.callTool({
      name: 'recall',
      arguments: { query: 'staging credential', scope: 'personal' },
    });
    const afterResults = JSON.parse((recallAfter.content as TextContent)[0].text);
    const found = afterResults.find((r: { memory: { id: string } }) => r.memory.id === stored.id);
    expect(found).toBeUndefined();
  });

  it('AE6: rejects project-scope remember without scope key when no default is set', async () => {
    const result = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'This should fail without a scope key',
        scope: 'project',
      },
    });

    expect(result.isError).toBe(true);
    const text = (result.content as TextContent)[0].text;
    expect(text).toContain('scope key');
  });

  it('stores personal, project, and team memories and recalls each by scope with isolation', async () => {
    // Store one memory in each scope
    await client.callTool({
      name: 'remember',
      arguments: {
        content: 'I prefer vim keybindings in all editors',
        scope: 'personal',
        tags: ['preferences'],
      },
    });

    await client.callTool({
      name: 'remember',
      arguments: {
        content: 'This project uses pnpm for package management',
        scope: 'project',
        scopeKey: 'my-app',
        tags: ['tooling'],
      },
    });

    await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Team deploys to production on Tuesdays only',
        scope: 'team',
        scopeKey: 'platform',
        tags: ['process'],
      },
    });

    // Recall personal — should only get personal memory
    const personalResult = await client.callTool({
      name: 'recall',
      arguments: { query: 'keybindings editors preferences vim', scope: 'personal' },
    });
    const personalResults = JSON.parse((personalResult.content as TextContent)[0].text);
    expect(personalResults.length).toBeGreaterThanOrEqual(1);
    expect(personalResults.every((r: { memory: { scope: string } }) => r.memory.scope === 'personal')).toBe(true);

    // Recall project — should only get project memory
    const projectResult = await client.callTool({
      name: 'recall',
      arguments: { query: 'pnpm package management tooling', scope: 'project', scopeKey: 'my-app' },
    });
    const projectResults = JSON.parse((projectResult.content as TextContent)[0].text);
    expect(projectResults.length).toBeGreaterThanOrEqual(1);
    expect(projectResults.every((r: { memory: { scope: string } }) => r.memory.scope === 'project')).toBe(true);

    // Recall team — should only get team memory
    const teamResult = await client.callTool({
      name: 'recall',
      arguments: { query: 'deploys production Tuesdays', scope: 'team', scopeKey: 'platform' },
    });
    const teamResults = JSON.parse((teamResult.content as TextContent)[0].text);
    expect(teamResults.length).toBeGreaterThanOrEqual(1);
    expect(teamResults.every((r: { memory: { scope: string } }) => r.memory.scope === 'team')).toBe(true);
  });
});
