import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type Database from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations } from '../../src/storage/migrations.js';
import { MemoryRepository } from '../../src/storage/memoryRepository.js';
import type { CreateMemoryInput, Memory } from '../../src/domain/types.js';

describe('MemoryRepository', () => {
  let db: Database.Database;
  let repo: MemoryRepository;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-repo-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    repo = new MemoryRepository(db);
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('create', () => {
    it('persists a memory with all required fields', () => {
      const input: CreateMemoryInput = {
        content: 'TypeScript uses structural typing',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['typescript', 'types'],
        source: 'conversation',
      };
      const memory = repo.create(input);

      expect(memory.id).toBeTruthy();
      expect(memory.content).toBe(input.content);
      expect(memory.scope).toBe('personal');
      expect(memory.scopeKey).toBe('alice');
      expect(memory.tags).toEqual(['typescript', 'types']);
      expect(memory.confidence).toBe(1.0);
      expect(memory.createdAt).toBeTruthy();
      expect(memory.updatedAt).toBeTruthy();
      expect(memory.lastAccessedAt).toBeNull();
      expect(memory.accessCount).toBe(0);
      expect(memory.source).toBe('conversation');
      expect(memory.forgotten).toBe(false);
    });

    it('creates a memory with default tags and source when omitted', () => {
      const memory = repo.create({
        content: 'A minimal memory',
        scope: 'project',
        scopeKey: 'proj-1',
      });

      expect(memory.tags).toEqual([]);
      expect(memory.source).toBeNull();
    });

    it('rejects empty content', () => {
      expect(() =>
        repo.create({
          content: '',
          scope: 'personal',
          scopeKey: 'alice',
        }),
      ).toThrow();
    });

    it('rejects invalid scope', () => {
      expect(() =>
        repo.create({
          content: 'some content',
          scope: 'invalid' as any,
          scopeKey: 'key',
        }),
      ).toThrow();
    });

    it('rejects missing scopeKey', () => {
      expect(() =>
        repo.create({
          content: 'some content',
          scope: 'personal',
          scopeKey: '',
        }),
      ).toThrow();
    });
  });

  describe('getById', () => {
    it('retrieves a stored memory by id', () => {
      const created = repo.create({
        content: 'findable memory',
        scope: 'personal',
        scopeKey: 'alice',
      });
      const found = repo.getById(created.id);
      expect(found).not.toBeNull();
      expect(found!.content).toBe('findable memory');
    });

    it('returns null for non-existent id', () => {
      const found = repo.getById('non-existent-uuid');
      expect(found).toBeNull();
    });

    it('does not return forgotten memories by default', () => {
      const created = repo.create({
        content: 'soon forgotten',
        scope: 'personal',
        scopeKey: 'alice',
      });
      repo.forget(created.id);
      const found = repo.getById(created.id);
      expect(found).toBeNull();
    });

    it('returns forgotten memories when includeForgotten is true', () => {
      const created = repo.create({
        content: 'forgotten but inspectable',
        scope: 'personal',
        scopeKey: 'alice',
      });
      repo.forget(created.id);
      const found = repo.getById(created.id, { includeForgotten: true });
      expect(found).not.toBeNull();
      expect(found!.forgotten).toBe(true);
    });
  });

  describe('findByScope', () => {
    it('returns memories matching scope and scopeKey', () => {
      repo.create({ content: 'personal-alice-1', scope: 'personal', scopeKey: 'alice' });
      repo.create({ content: 'personal-alice-2', scope: 'personal', scopeKey: 'alice' });
      repo.create({ content: 'personal-bob-1', scope: 'personal', scopeKey: 'bob' });
      repo.create({ content: 'project-proj1-1', scope: 'project', scopeKey: 'proj1' });

      const aliceMemories = repo.findByScope('personal', 'alice');
      expect(aliceMemories).toHaveLength(2);
      expect(aliceMemories.every((m) => m.scopeKey === 'alice')).toBe(true);
    });

    it('memories with same scope but different keys do not overlap', () => {
      repo.create({ content: 'for alice', scope: 'personal', scopeKey: 'alice' });
      repo.create({ content: 'for bob', scope: 'personal', scopeKey: 'bob' });

      const alice = repo.findByScope('personal', 'alice');
      const bob = repo.findByScope('personal', 'bob');

      expect(alice).toHaveLength(1);
      expect(bob).toHaveLength(1);
      expect(alice[0].content).toBe('for alice');
      expect(bob[0].content).toBe('for bob');
    });

    it('does not return forgotten memories by default', () => {
      const m = repo.create({ content: 'will forget', scope: 'personal', scopeKey: 'alice' });
      repo.create({ content: 'will keep', scope: 'personal', scopeKey: 'alice' });
      repo.forget(m.id);

      const results = repo.findByScope('personal', 'alice');
      expect(results).toHaveLength(1);
      expect(results[0].content).toBe('will keep');
    });

    it('remembered personal, project, and team memories persist with distinct scopes', () => {
      repo.create({ content: 'personal note', scope: 'personal', scopeKey: 'user1' });
      repo.create({ content: 'project note', scope: 'project', scopeKey: 'proj1' });
      repo.create({ content: 'team note', scope: 'team', scopeKey: 'team1' });

      expect(repo.findByScope('personal', 'user1')).toHaveLength(1);
      expect(repo.findByScope('project', 'proj1')).toHaveLength(1);
      expect(repo.findByScope('team', 'team1')).toHaveLength(1);

      // Cross-scope isolation
      expect(repo.findByScope('personal', 'proj1')).toHaveLength(0);
      expect(repo.findByScope('project', 'user1')).toHaveLength(0);
    });
  });

  describe('update', () => {
    it('updates content and tags', () => {
      const created = repo.create({
        content: 'original',
        scope: 'personal',
        scopeKey: 'alice',
        tags: ['old'],
      });

      const updated = repo.update(created.id, {
        content: 'updated content',
        tags: ['new', 'updated'],
      });

      expect(updated.content).toBe('updated content');
      expect(updated.tags).toEqual(['new', 'updated']);
      expect(updated.updatedAt >= created.updatedAt).toBe(true);
      expect(updated.createdAt).toBe(created.createdAt);
    });

    it('throws for non-existent memory', () => {
      expect(() => repo.update('no-such-id', { content: 'x' })).toThrow();
    });
  });

  describe('markAccessed', () => {
    it('updates access metadata without changing creation metadata', () => {
      const created = repo.create({
        content: 'access me',
        scope: 'personal',
        scopeKey: 'alice',
      });

      const accessed = repo.markAccessed(created.id);

      expect(accessed.accessCount).toBe(1);
      expect(accessed.lastAccessedAt).toBeTruthy();
      expect(accessed.createdAt).toBe(created.createdAt);
      expect(accessed.content).toBe(created.content);
    });

    it('increments accessCount on subsequent calls', () => {
      const created = repo.create({
        content: 'access me often',
        scope: 'personal',
        scopeKey: 'alice',
      });

      repo.markAccessed(created.id);
      repo.markAccessed(created.id);
      const accessed = repo.markAccessed(created.id);

      expect(accessed.accessCount).toBe(3);
    });
  });

  describe('confirm', () => {
    it('resets confidence to 1.0', () => {
      const created = repo.create({
        content: 'low confidence',
        scope: 'personal',
        scopeKey: 'alice',
      });

      // Manually lower confidence via update
      const lowConf = repo.update(created.id, { confidence: 0.5 });
      expect(lowConf.confidence).toBe(0.5);

      const confirmed = repo.confirm(created.id);
      expect(confirmed.confidence).toBe(1.0);
      // updatedAt should be >= the previous update
      expect(confirmed.updatedAt >= lowConf.updatedAt).toBe(true);
    });
  });

  describe('forget', () => {
    it('marks a memory as forgotten', () => {
      const created = repo.create({
        content: 'forgettable',
        scope: 'personal',
        scopeKey: 'alice',
      });

      repo.forget(created.id);

      // Ordinary read no longer returns it
      const found = repo.getById(created.id);
      expect(found).toBeNull();
    });

    it('forgotten memories are still inspectable', () => {
      const created = repo.create({
        content: 'forgotten but there',
        scope: 'personal',
        scopeKey: 'alice',
      });

      repo.forget(created.id);

      const found = repo.getById(created.id, { includeForgotten: true });
      expect(found).not.toBeNull();
      expect(found!.forgotten).toBe(true);
    });
  });

  describe('persistence across reopens', () => {
    it('reopening the same database file preserves stored memories and migration state', () => {
      const dbPath = path.join(tmpDir, 'persist.db');
      const db1 = openDatabase(dbPath);
      applyMigrations(db1);
      const repo1 = new MemoryRepository(db1);

      const created = repo1.create({
        content: 'survives reopen',
        scope: 'project',
        scopeKey: 'proj-x',
        tags: ['persistent'],
      });
      closeDatabase(db1);

      const db2 = openDatabase(dbPath);
      applyMigrations(db2); // should be idempotent
      const repo2 = new MemoryRepository(db2);

      const found = repo2.getById(created.id);
      expect(found).not.toBeNull();
      expect(found!.content).toBe('survives reopen');
      expect(found!.tags).toEqual(['persistent']);
      closeDatabase(db2);
    });
  });
});
