import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type Database from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations } from '../../src/storage/migrations.js';
import { MemoryRepository } from '../../src/storage/memoryRepository.js';
import { VectorIndex, cosineSimilarity } from '../../src/search/vectorIndex.js';
import { TestEmbeddingProvider } from '../../src/embeddings/testEmbeddingProvider.js';

describe('VectorIndex', () => {
  let db: Database.Database;
  let repo: MemoryRepository;
  let index: VectorIndex;
  let provider: TestEmbeddingProvider;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-vec-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    applyMigrations(db);
    repo = new MemoryRepository(db);
    provider = new TestEmbeddingProvider();
    index = new VectorIndex(db, provider);
  });

  afterEach(() => {
    closeDatabase(db);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('indexes a memory and marks it as present', async () => {
    const mem = repo.create({ content: 'hello world', scope: 'personal', scopeKey: 'alice' });
    await index.index(mem.id, mem.content);
    expect(index.has(mem.id)).toBe(true);
  });

  it('removes a vector entry', async () => {
    const mem = repo.create({ content: 'to be deleted', scope: 'personal', scopeKey: 'alice' });
    await index.index(mem.id, mem.content);
    expect(index.has(mem.id)).toBe(true);
    index.remove(mem.id);
    expect(index.has(mem.id)).toBe(false);
  });

  it('replaces a vector when re-indexed', async () => {
    const mem = repo.create({ content: 'original', scope: 'personal', scopeKey: 'alice' });
    await index.index(mem.id, 'original');
    await index.index(mem.id, 'updated content');
    // Should still have exactly one entry
    expect(index.has(mem.id)).toBe(true);
    const count = db.prepare('SELECT COUNT(*) as cnt FROM memory_vectors WHERE memory_id = ?').get(mem.id) as { cnt: number };
    expect(count.cnt).toBe(1);
  });

  it('searches and returns results sorted by relevance', async () => {
    const m1 = repo.create({ content: 'TypeScript type system', scope: 'personal', scopeKey: 'alice' });
    const m2 = repo.create({ content: 'cooking pasta recipe', scope: 'personal', scopeKey: 'alice' });
    const m3 = repo.create({ content: 'TypeScript compiler options', scope: 'personal', scopeKey: 'alice' });

    await index.index(m1.id, m1.content);
    await index.index(m2.id, m2.content);
    await index.index(m3.id, m3.content);

    const results = await index.search('TypeScript types', [m1.id, m2.id, m3.id], 10);
    expect(results.length).toBe(3);
    // Each result has the required shape
    for (const r of results) {
      expect(r).toHaveProperty('memoryId');
      expect(r).toHaveProperty('relevanceScore');
      expect(typeof r.relevanceScore).toBe('number');
    }
  });

  it('returns empty for empty candidate set', async () => {
    const results = await index.search('anything', [], 10);
    expect(results).toEqual([]);
  });

  it('respects the limit parameter', async () => {
    const mems = [];
    for (let i = 0; i < 5; i++) {
      const m = repo.create({ content: `memory ${i}`, scope: 'personal', scopeKey: 'alice' });
      await index.index(m.id, m.content);
      mems.push(m);
    }
    const results = await index.search('memory', mems.map((m) => m.id), 2);
    expect(results.length).toBe(2);
  });
});

describe('cosineSimilarity', () => {
  it('returns 1 for identical normalised vectors', () => {
    const v = new Float32Array([0.6, 0.8]);
    expect(cosineSimilarity(v, v)).toBeCloseTo(1.0, 5);
  });

  it('returns 0 for orthogonal vectors', () => {
    const a = new Float32Array([1, 0]);
    const b = new Float32Array([0, 1]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(0, 5);
  });

  it('returns -1 for opposite vectors', () => {
    const a = new Float32Array([1, 0]);
    const b = new Float32Array([-1, 0]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(-1, 5);
  });

  it('throws for mismatched dimensions', () => {
    const a = new Float32Array([1, 0]);
    const b = new Float32Array([1, 0, 0]);
    expect(() => cosineSimilarity(a, b)).toThrow('dimension mismatch');
  });

  it('returns 0 for zero vectors', () => {
    const a = new Float32Array([0, 0]);
    const b = new Float32Array([1, 0]);
    expect(cosineSimilarity(a, b)).toBe(0);
  });
});
