import type BetterSqlite3 from 'better-sqlite3';
import type { MemoryScope } from '../config/scope.js';
import type { EmbeddingProvider } from '../embeddings/embeddingProvider.js';
import { VectorIndex } from './vectorIndex.js';

export interface RetrievalQuery {
  query: string;
  scope?: MemoryScope;
  scopeKey?: string;
  tags?: string[];
  limit?: number;
}

export interface RetrievalResult {
  memoryId: string;
  relevanceScore: number;
}

const DEFAULT_LIMIT = 10;

/**
 * Combines embedding generation, vector search, and scope/tag filtering
 * to retrieve semantically relevant memory candidates.
 */
export class RetrievalService {
  private db: BetterSqlite3.Database;
  private vectorIndex: VectorIndex;

  constructor(db: BetterSqlite3.Database, provider: EmbeddingProvider) {
    this.db = db;
    this.vectorIndex = new VectorIndex(db, provider);
  }

  /**
   * Index a memory for later retrieval.
   */
  async indexMemory(memoryId: string, content: string): Promise<void> {
    await this.vectorIndex.index(memoryId, content);
  }

  /**
   * Remove a memory from the vector index.
   */
  removeMemory(memoryId: string): void {
    this.vectorIndex.remove(memoryId);
  }

  /**
   * Search for memories semantically matching the query, filtered by scope and tags.
   */
  async recall(query: RetrievalQuery): Promise<RetrievalResult[]> {
    const limit = query.limit ?? DEFAULT_LIMIT;

    // Build candidate set from scope/tag filters
    const candidateIds = this.getCandidateIds(query);

    if (candidateIds.length === 0) {
      return [];
    }

    return this.vectorIndex.search(query.query, candidateIds, limit);
  }

  /**
   * Get the underlying VectorIndex (for direct access in tests or advanced use).
   */
  getVectorIndex(): VectorIndex {
    return this.vectorIndex;
  }

  /**
   * Build a list of memory IDs that pass scope and tag filters.
   * Only non-forgotten memories are considered.
   */
  private getCandidateIds(query: RetrievalQuery): string[] {
    const conditions: string[] = ['forgotten = 0'];
    const params: unknown[] = [];

    if (query.scope) {
      conditions.push('scope = ?');
      params.push(query.scope);
    }

    if (query.scopeKey) {
      conditions.push('scope_key = ?');
      params.push(query.scopeKey);
    }

    if (query.tags && query.tags.length > 0) {
      // Filter by tags — at least one tag must match.
      // SQLite JSON: use json_each to check array membership.
      const tagPlaceholders = query.tags.map(() => '?').join(', ');
      conditions.push(
        `EXISTS (SELECT 1 FROM json_each(tags) WHERE json_each.value IN (${tagPlaceholders}))`,
      );
      params.push(...query.tags);
    }

    const sql = `SELECT id FROM memories WHERE ${conditions.join(' AND ')}`;
    const rows = this.db.prepare(sql).all(...params) as { id: string }[];

    return rows.map((r) => r.id);
  }
}
