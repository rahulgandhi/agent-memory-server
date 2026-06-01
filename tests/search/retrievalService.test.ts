import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type Database from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations } from '../../src/storage/migrations.js';
import { MemoryRepository } from '../../src/storage/memoryRepository.js';
import { RetrievalService } from '../../src/search/retrievalService.js';
import { TestEmbeddingProvider } from '../../src/embeddings/testEmbeddingProvider.js';
import type { CreateMemoryInput } from '../../src/domain/types.js';

describe('RetrievalService', () => {
  let db: Database.Database;
  let repo: MemoryRepository;
  let service: RetrievalService;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-retrieval-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    repo = new MemoryRepository(db);
    service = new RetrievalService(db, new TestEmbeddingProvider());
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function createAndIndex(input: CreateMemoryInput) {
    const mem = repo.create(input);
    await service.indexMemory(mem.id, mem.content);
    return mem;
  }

  describe('deterministic ranking', () => {
    it('returns stable ranking for known memories', async () => {
      const m1 = await createAndIndex({
        content: 'TypeScript uses structural typing for interfaces',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['typescript'],
      });
      const m2 = await createAndIndex({
        content: 'Python uses duck typing at runtime',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['python'],
      });
      const m3 = await createAndIndex({
        content: 'The best pasta recipe uses fresh tomatoes',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['cooking'],
      });

      const results1 = await service.recall({ query: 'TypeScript type system', scope: 'personal', scopeKey: 'alice' });
      const results2 = await service.recall({ query: 'TypeScript type system', scope: 'personal', scopeKey: 'alice' });

      // Stable: same order each time
      expect(results1.map((r) => r.memoryId)).toEqual(results2.map((r) => r.memoryId));
      expect(results1.map((r) => r.relevanceScore)).toEqual(results2.map((r) => r.relevanceScore));
      // All three memories are returned
      expect(results1).toHaveLength(3);
    });
  });

  describe('scope filtering', () => {
    it('prevents out-of-scope memories from appearing', async () => {
      await createAndIndex({
        content: 'Personal note about TypeScript',
        scope: 'personal',
        scopeKey: 'alice',
      });
      const projectMem = await createAndIndex({
        content: 'Project note about TypeScript',
        scope: 'project',
        scopeKey: 'proj-1',
      });

      const results = await service.recall({ query: 'TypeScript', scope: 'project', scopeKey: 'proj-1' });
      expect(results.every((r) => r.memoryId === projectMem.id)).toBe(true);
    });

    it('scope-key filters prevent memories from another repo/context', async () => {
      await createAndIndex({
        content: 'Build system uses webpack',
        scope: 'project',
        scopeKey: 'repo-alpha',
      });
      const betaMem = await createAndIndex({
        content: 'Build system uses vite',
        scope: 'project',
        scopeKey: 'repo-beta',
      });

      const results = await service.recall({ query: 'build system', scope: 'project', scopeKey: 'repo-beta' });
      expect(results).toHaveLength(1);
      expect(results[0].memoryId).toBe(betaMem.id);
    });
  });

  describe('tag filtering', () => {
    it('narrows results by tag without bypassing relevance ranking', async () => {
      const m1 = await createAndIndex({
        content: 'TypeScript compiler options',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['typescript', 'config'],
      });
      await createAndIndex({
        content: 'TypeScript generics guide',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['typescript', 'advanced'],
      });

      const results = await service.recall({
        query: 'TypeScript',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['config'],
      });

      expect(results).toHaveLength(1);
      expect(results[0].memoryId).toBe(m1.id);
      expect(typeof results[0].relevanceScore).toBe('number');
    });
  });

  describe('error handling', () => {
    it('returns empty when no memories match scope', async () => {
      const results = await service.recall({ query: 'anything', scope: 'team', scopeKey: 'no-such-team' });
      expect(results).toEqual([]);
    });

    it('returns empty when memories exist but none are indexed', async () => {
      // Create without indexing
      repo.create({ content: 'unindexed memory', scope: 'personal', scopeKey: 'alice' });
      const results = await service.recall({ query: 'unindexed', scope: 'personal', scopeKey: 'alice' });
      // The memory is a candidate by scope, but has no vector, so it won't appear
      expect(results).toEqual([]);
    });
  });

  describe('updating a memory', () => {
    it('refreshes its indexed representation', async () => {
      const mem = await createAndIndex({
        content: 'Original content about cats',
        scope: 'personal',
        scopeKey: 'alice',
      });

      // Re-index with updated content
      repo.update(mem.id, { content: 'Updated content about TypeScript compilers' });
      await service.indexMemory(mem.id, 'Updated content about TypeScript compilers');

      const results = await service.recall({ query: 'TypeScript compilers', scope: 'personal', scopeKey: 'alice' });
      expect(results).toHaveLength(1);
      expect(results[0].memoryId).toBe(mem.id);
    });
  });

  describe('forgotten memories', () => {
    it('excludes forgotten memories from results', async () => {
      const mem = await createAndIndex({
        content: 'Remember then forget',
        scope: 'personal',
        scopeKey: 'alice',
      });

      repo.forget(mem.id);

      const results = await service.recall({ query: 'Remember then forget', scope: 'personal', scopeKey: 'alice' });
      expect(results).toEqual([]);
    });
  });

  describe('limit', () => {
    it('respects the result limit', async () => {
      for (let i = 0; i < 5; i++) {
        await createAndIndex({
          content: `Memory number ${i} about testing`,
          scope: 'personal',
          scopeKey: 'alice',
        });
      }

      const results = await service.recall({ query: 'testing', scope: 'personal', scopeKey: 'alice', limit: 2 });
      expect(results).toHaveLength(2);
    });
  });
});
