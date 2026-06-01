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
import { MemoryService } from '../../src/domain/memoryService.js';
import type { CreateMemoryInput } from '../../src/domain/types.js';

describe('MemoryService', () => {
  let db: Database.Database;
  let repo: MemoryRepository;
  let retrieval: RetrievalService;
  let provider: TestEmbeddingProvider;
  let service: MemoryService;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-memsvc-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    provider = new TestEmbeddingProvider();
    repo = new MemoryRepository(db);
    retrieval = new RetrievalService(db, provider);
    service = new MemoryService(repo, retrieval, provider);
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('AE1: recall stored project memory with scope and metadata', () => {
    it('returns a stored memory with correct scope and metadata', async () => {
      const input: CreateMemoryInput = {
        content: 'Our API uses REST with JSON responses',
        scope: 'project',
        scopeKey: 'proj-alpha',
        tags: ['api', 'architecture'],
        source: 'conversation',
      };

      await service.remember(input);
      const results = await service.recall({
        query: 'What API style does the project use?',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      expect(results.length).toBeGreaterThanOrEqual(1);
      const found = results[0];
      expect(found.memory.content).toBe(input.content);
      expect(found.memory.scope).toBe('project');
      expect(found.memory.scopeKey).toBe('proj-alpha');
      expect(found.memory.tags).toEqual(['api', 'architecture']);
      expect(found.relevanceScore).toBeGreaterThan(0);
    });
  });

  describe('AE2: personal and team conflict annotation', () => {
    it('annotates memories from different scopes as conflicts', async () => {
      await service.remember({
        content: 'We deploy on Fridays using blue-green deployment',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['deployment'],
      });
      await service.remember({
        content: 'Team policy: never deploy on Fridays, use canary releases',
        scope: 'team',
        scopeKey: 'team-alpha',
        tags: ['deployment'],
      });

      // Recall without scope filter to surface all
      const results = await service.recall({
        query: 'deployment strategy for Fridays',
      });

      expect(results.length).toBe(2);
      const withConflicts = results.filter((r) => r.conflictMarker);
      expect(withConflicts.length).toBe(2);
      expect(withConflicts[0].conflictMarker!.conflictsWith.length).toBeGreaterThan(0);
    });
  });

  describe('AE3: old unconfirmed memory ranks below fresher memory', () => {
    it('ranks a stale memory below a fresh one with similar relevance', async () => {
      // Create an old memory by backdating it in the database
      const oldMem = await service.remember({
        content: 'TypeScript config uses strict mode',
        scope: 'project',
        scopeKey: 'proj-alpha',
        tags: ['typescript'],
      });
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      db.prepare('UPDATE memories SET created_at = ?, updated_at = ? WHERE id = ?')
        .run(thirtyDaysAgo.toISOString(), thirtyDaysAgo.toISOString(), oldMem.id);

      const freshMem = await service.remember({
        content: 'TypeScript strict mode is enabled in tsconfig',
        scope: 'project',
        scopeKey: 'proj-alpha',
        tags: ['typescript'],
      });

      const results = await service.recall({
        query: 'TypeScript strict mode config',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      expect(results.length).toBe(2);
      // Fresh memory should rank higher (or equal) due to higher confidence
      const freshIndex = results.findIndex((r) => r.memory.id === freshMem.id);
      const oldIndex = results.findIndex((r) => r.memory.id === oldMem.id);
      expect(freshIndex).toBeLessThan(oldIndex);
    });
  });

  describe('AE5: forgotten memories excluded from recall', () => {
    it('does not return forgotten memories', async () => {
      const mem = await service.remember({
        content: 'Obsolete deployment process using FTP',
        scope: 'project',
        scopeKey: 'proj-alpha',
        tags: ['deployment'],
      });

      await service.forget(mem.id);

      const results = await service.recall({
        query: 'deployment process',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      const ids = results.map((r) => r.memory.id);
      expect(ids).not.toContain(mem.id);
    });
  });

  describe('scope isolation', () => {
    it('excludes memories from a different project key', async () => {
      await service.remember({
        content: 'Uses PostgreSQL for data storage',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });
      await service.remember({
        content: 'Uses MongoDB for data storage',
        scope: 'project',
        scopeKey: 'proj-beta',
      });

      const results = await service.recall({
        query: 'data storage',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      expect(results.length).toBe(1);
      expect(results[0].memory.scopeKey).toBe('proj-alpha');
    });
  });

  describe('confirm refreshes confidence', () => {
    it('resets confidence without creating a duplicate', async () => {
      const mem = await service.remember({
        content: 'Important architectural decision: use microservices',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      // Backdate to trigger decay
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      db.prepare('UPDATE memories SET created_at = ?, updated_at = ? WHERE id = ?')
        .run(thirtyDaysAgo.toISOString(), thirtyDaysAgo.toISOString(), mem.id);

      // Confidence should be decayed
      const before = service.getById(mem.id);
      expect(before!.confidence).toBeLessThan(0.5);

      // Confirm resets confidence
      await service.confirm(mem.id);
      const after = service.getById(mem.id);
      expect(after!.confidence).toBeCloseTo(1.0, 1);

      // No duplicates
      const all = repo.findByScope('project', 'proj-alpha');
      expect(all.length).toBe(1);
    });
  });

  describe('access tracking', () => {
    it('updates access count and last-accessed metadata on recall', async () => {
      const mem = await service.remember({
        content: 'API authentication uses JWT tokens',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      expect(mem.accessCount).toBe(0);
      expect(mem.lastAccessedAt).toBeNull();

      await service.recall({
        query: 'authentication method',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      const updated = repo.getById(mem.id);
      expect(updated!.accessCount).toBeGreaterThan(0);
      expect(updated!.lastAccessedAt).not.toBeNull();
    });
  });

  describe('surface-all conflict strategy', () => {
    it('returns all relevant conflict evidence without scope filter', async () => {
      await service.remember({
        content: 'Use tabs for indentation in all files',
        scope: 'personal',
        scopeKey: 'alice',
      });
      await service.remember({
        content: 'Use spaces for indentation in all files',
        scope: 'team',
        scopeKey: 'team-1',
      });
      await service.remember({
        content: 'Indentation style: 2-space indent',
        scope: 'project',
        scopeKey: 'proj-1',
      });

      // No scope filter = surface-all
      const results = await service.recall({
        query: 'indentation style',
      });

      expect(results.length).toBe(3);
      // All should be marked as conflicts (3 different scopes)
      const conflicting = results.filter((r) => r.conflictMarker);
      expect(conflicting.length).toBe(3);
    });
  });

  describe('updating memory content', () => {
    it('persists content changes and refreshes retrieval index', async () => {
      const mem = await service.remember({
        content: 'Database uses MySQL 5.7',
        scope: 'project',
        scopeKey: 'proj-alpha',
        tags: ['database'],
      });

      await service.update(mem.id, { content: 'Database uses PostgreSQL 15' });

      const updated = service.getById(mem.id);
      expect(updated!.content).toBe('Database uses PostgreSQL 15');

      // The new content should be findable
      const results = await service.recall({
        query: 'PostgreSQL database version',
        scope: 'project',
        scopeKey: 'proj-alpha',
      });

      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results[0].memory.content).toBe('Database uses PostgreSQL 15');
    });
  });
});
