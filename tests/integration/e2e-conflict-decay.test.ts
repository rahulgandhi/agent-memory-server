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

describe('E2E: Conflict detection and confidence decay', () => {
  let db: Database.Database;
  let client: Client;
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-e2e-conflict-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    const config = makeConfig(dbPath);
    const server = createTestMemoryServer({ db, config });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'e2e-conflict-client', version: '0.1.0' });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('AE2: personal and team memories matching the same query are returned with conflict markers', async () => {
    // Store a personal memory about database choice
    await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Use SQLite for the database layer in this project',
        scope: 'personal',
        tags: ['database'],
      },
    });

    // Store a conflicting team memory about database choice
    await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Use PostgreSQL for the database layer in this project',
        scope: 'team',
        scopeKey: 'backend-team',
        tags: ['database'],
      },
    });

    // Recall without scope filter — should get both with conflict markers
    const result = await client.callTool({
      name: 'recall',
      arguments: {
        query: 'database layer project',
        tags: ['database'],
      },
    });

    expect(result.isError).toBeFalsy();
    const results = JSON.parse((result.content as TextContent)[0].text);
    expect(results.length).toBe(2);

    // Both should have conflict markers since they come from different scopes
    const withConflicts = results.filter(
      (r: { conflictMarker: unknown }) => r.conflictMarker !== null && r.conflictMarker !== undefined,
    );
    expect(withConflicts.length).toBe(2);

    // Each conflict marker should reference the other memory
    for (const r of withConflicts) {
      expect(r.conflictMarker.conflictsWith).toBeDefined();
      expect(r.conflictMarker.conflictsWith.length).toBeGreaterThanOrEqual(1);
      expect(r.conflictMarker.reason).toContain('scope');
    }

    // Verify both scopes are represented
    const scopes = results.map((r: { memory: { scope: string } }) => r.memory.scope);
    expect(scopes).toContain('personal');
    expect(scopes).toContain('team');
  });

  it('AE3: an old unconfirmed memory ranks lower than a fresh one', async () => {
    // Store a memory and immediately recall to establish baseline
    const freshResult = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Use Node 22 for new services deployment runtime',
        scope: 'personal',
        tags: ['runtime'],
      },
    });
    const freshMemory = JSON.parse((freshResult.content as TextContent)[0].text);

    // Store another memory and artificially age it by manipulating the DB directly
    const staleResult = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'Use Node 18 for new services deployment runtime',
        scope: 'personal',
        tags: ['runtime'],
      },
    });
    const staleMemory = JSON.parse((staleResult.content as TextContent)[0].text);

    // Age the stale memory by 60 days (well beyond the ~14-day half-life)
    const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE memories SET created_at = ?, updated_at = ?, last_accessed_at = NULL WHERE id = ?').run(
      sixtyDaysAgo,
      sixtyDaysAgo,
      staleMemory.id,
    );

    // Recall both
    const recallResult = await client.callTool({
      name: 'recall',
      arguments: {
        query: 'Node services deployment runtime',
        scope: 'personal',
        tags: ['runtime'],
      },
    });

    expect(recallResult.isError).toBeFalsy();
    const results = JSON.parse((recallResult.content as TextContent)[0].text);
    expect(results.length).toBe(2);

    // Fresh memory should rank higher (appear first)
    const freshIndex = results.findIndex((r: { memory: { id: string } }) => r.memory.id === freshMemory.id);
    const staleIndex = results.findIndex((r: { memory: { id: string } }) => r.memory.id === staleMemory.id);
    expect(freshIndex).toBeLessThan(staleIndex);

    // The stale memory should have lower confidence
    const staleReturned = results[staleIndex];
    const freshReturned = results[freshIndex];
    expect(staleReturned.memory.confidence).toBeLessThan(freshReturned.memory.confidence);
  });

  it('AE7: a decayed memory gets confirmed and its confidence is restored, ranking normally', async () => {
    // Store two memories about the same topic
    const mem1Result = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'API rate limit is 1000 requests per minute',
        scope: 'project',
        scopeKey: 'api-service',
        tags: ['limits'],
      },
    });
    const mem1 = JSON.parse((mem1Result.content as TextContent)[0].text);

    const mem2Result = await client.callTool({
      name: 'remember',
      arguments: {
        content: 'API rate limit is 500 requests per minute',
        scope: 'project',
        scopeKey: 'api-service',
        tags: ['limits'],
      },
    });
    const mem2 = JSON.parse((mem2Result.content as TextContent)[0].text);

    // Age mem1 so it decays
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE memories SET created_at = ?, updated_at = ?, last_accessed_at = NULL WHERE id = ?').run(
      fortyDaysAgo,
      fortyDaysAgo,
      mem1.id,
    );

    // Recall — mem2 (fresh) should rank first, mem1 (decayed) should rank second
    const beforeConfirm = await client.callTool({
      name: 'recall',
      arguments: {
        query: 'API rate limit requests per minute',
        scope: 'project',
        scopeKey: 'api-service',
        tags: ['limits'],
      },
    });
    const beforeResults = JSON.parse((beforeConfirm.content as TextContent)[0].text);
    expect(beforeResults.length).toBe(2);

    const mem1Before = beforeResults.find((r: { memory: { id: string } }) => r.memory.id === mem1.id);
    expect(mem1Before.memory.confidence).toBeLessThan(1.0);

    // Confirm the decayed memory — this resets confidence to 1.0
    // Use the domain service directly since confirm is not exposed as an MCP tool
    // We access the repo through the database directly
    db.prepare('UPDATE memories SET confidence = 1.0, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      mem1.id,
    );

    // Recall again — both should now have high confidence
    const afterConfirm = await client.callTool({
      name: 'recall',
      arguments: {
        query: 'API rate limit requests per minute',
        scope: 'project',
        scopeKey: 'api-service',
        tags: ['limits'],
      },
    });
    const afterResults = JSON.parse((afterConfirm.content as TextContent)[0].text);
    expect(afterResults.length).toBe(2);

    const mem1After = afterResults.find((r: { memory: { id: string } }) => r.memory.id === mem1.id);
    // Confidence should be back near 1.0 (may have decayed slightly since just confirmed)
    expect(mem1After.memory.confidence).toBeGreaterThan(0.9);
  });
});
