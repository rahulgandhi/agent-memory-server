import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import type Database from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations } from '../../src/storage/migrations.js';
import { MemoryRepository } from '../../src/storage/memoryRepository.js';
import { RetrievalService } from '../../src/search/retrievalService.js';
import { LocalEmbeddingProvider } from '../../src/embeddings/localEmbeddingProvider.js';
import { MemoryService } from '../../src/domain/memoryService.js';
import type { Memory } from '../../src/domain/types.js';

const cliPath = path.resolve('src/cli/index.ts');

function createTestStack(dbPath: string) {
  const db = openDatabase(dbPath);
  applyMigrations(db);
  const provider = new LocalEmbeddingProvider();
  const repo = new MemoryRepository(db);
  const retrieval = new RetrievalService(db, provider);
  const service = new MemoryService(repo, retrieval, provider);
  return { db, repo, retrieval, provider, service };
}

function runCli(dbPath: string, ...args: string[]): string {
  return execFileSync('npx', ['tsx', cliPath, ...args], {
    encoding: 'utf-8',
    timeout: 15000,
    env: {
      ...process.env,
      AMS_DATABASE_PATH: dbPath,
    },
  }).trim();
}

describe('CLI memory commands', () => {
  let tmpDir: string;
  let dbPath: string;
  let db: Database.Database;
  let repo: MemoryRepository;
  let service: MemoryService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-cli-test-'));
    dbPath = path.join(tmpDir, 'test.db');
    const stack = createTestStack(dbPath);
    db = stack.db;
    repo = stack.repo;
    service = stack.service;
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('remember', () => {
    it('creates a memory in the requested scope', () => {
      const output = runCli(dbPath, 'remember', 'TypeScript is great', '--scope', 'personal');
      expect(output).toContain('[personal:');
      expect(output).toContain('TypeScript is great');
      expect(output).toContain('confidence:100%');

      // Verify it's in the database
      const memories = repo.findByScope('personal', os.userInfo().username || 'default');
      expect(memories.length).toBe(1);
      expect(memories[0].content).toBe('TypeScript is great');
    });

    it('uses explicit project scope key', () => {
      const output = runCli(dbPath, 'remember', 'Use ESM imports', '--scope', 'project', '--scope-key', 'my-project');
      expect(output).toContain('[project:my-project]');
      expect(output).toContain('Use ESM imports');
    });

    it('uses explicit team scope key', () => {
      const output = runCli(dbPath, 'remember', 'Team standup at 9am', '--scope', 'team', '--scope-key', 'team-alpha');
      expect(output).toContain('[team:team-alpha]');
    });

    it('stores comma-separated tags', () => {
      const output = runCli(dbPath, 'remember', 'Test with vitest', '--tags', 'testing,vitest');
      expect(output).toContain('tags:testing,vitest');
    });
  });

  describe('recall', () => {
    it('prints relevant memories with scope and confidence metadata', async () => {
      await service.remember({
        content: 'Our API uses REST with JSON responses',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
        tags: ['api'],
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'recall', 'What API style?', '--scope', 'personal');
      expect(output).toContain('REST');
      expect(output).toContain('[personal:');
      expect(output).toContain('relevance:');
      expect(output).toContain('confidence:');
    });
  });

  describe('list', () => {
    it('lists memories filtered by scope', async () => {
      await service.remember({
        content: 'Memory one',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
        tags: ['first'],
      });
      await service.remember({
        content: 'Memory two',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
        tags: ['second'],
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'list', '--scope', 'personal');
      expect(output).toContain('Memory one');
      expect(output).toContain('Memory two');
    });

    it('filters by tags', async () => {
      await service.remember({
        content: 'Tagged memory',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
        tags: ['keep'],
      });
      await service.remember({
        content: 'Other memory',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
        tags: ['skip'],
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'list', '--scope', 'personal', '--tags', 'keep');
      expect(output).toContain('Tagged memory');
      expect(output).not.toContain('Other memory');
    });

    it('shows stale memories when --stale flag used', async () => {
      // Create memory then set low confidence directly
      const mem = await service.remember({
        content: 'Stale memory',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      repo.update(mem.id, { confidence: 0.2 });

      await service.remember({
        content: 'Fresh memory',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'list', '--scope', 'personal', '--stale');
      expect(output).toContain('Stale memory');
      expect(output).not.toContain('Fresh memory');
    });
  });

  describe('confirm', () => {
    it('refreshes confidence for a memory', async () => {
      const mem = await service.remember({
        content: 'Needs confirmation',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      // Lower confidence
      repo.update(mem.id, { confidence: 0.3 });
      closeDatabase(db);

      const output = runCli(dbPath, 'confirm', mem.id);
      expect(output).toContain('Confirmed:');
      expect(output).toContain('confidence:100%');
    });
  });

  describe('forget', () => {
    it('prevents a memory from appearing in recall', async () => {
      const mem = await service.remember({
        content: 'Forget me please',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      closeDatabase(db);

      const forgetOutput = runCli(dbPath, 'forget', mem.id);
      expect(forgetOutput).toContain('Forgotten:');
      expect(forgetOutput).toContain(mem.id);

      // Recall should not find the forgotten memory
      const recallOutput = runCli(dbPath, 'recall', 'Forget me please', '--scope', 'personal');
      expect(recallOutput).not.toContain(mem.id);
    });
  });

  describe('edit', () => {
    it('updates content of a memory', async () => {
      const mem = await service.remember({
        content: 'Old content',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'edit', mem.id, 'New content');
      expect(output).toContain('Updated:');
      expect(output).toContain('New content');
    });
  });

  describe('--json output', () => {
    it('produces valid JSON for recall', async () => {
      const mem = await service.remember({
        content: 'JSON test memory',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'recall', 'JSON test', '--scope', 'personal', '--json');
      const parsed = JSON.parse(output);
      expect(Array.isArray(parsed)).toBe(true);
      if (parsed.length > 0) {
        expect(parsed[0].memory.id).toBe(mem.id);
      }
    });

    it('produces valid JSON for list', async () => {
      await service.remember({
        content: 'JSON list test',
        scope: 'personal',
        scopeKey: os.userInfo().username || 'default',
      });
      closeDatabase(db);

      const output = runCli(dbPath, 'list', '--scope', 'personal', '--json');
      const parsed = JSON.parse(output);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBeGreaterThanOrEqual(1);
      expect(parsed[0].content).toBe('JSON list test');
    });
  });
});
