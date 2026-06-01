import type BetterSqlite3 from 'better-sqlite3';
import type { EmbeddingProvider } from '../embeddings/embeddingProvider.js';

export interface VectorRecord {
  memoryId: string;
  embedding: Float32Array;
}

/**
 * Manages vector storage and cosine-similarity search over the
 * `memory_vectors` table in SQLite.
 */
export class VectorIndex {
  private db: BetterSqlite3.Database;
  private provider: EmbeddingProvider;

  constructor(db: BetterSqlite3.Database, provider: EmbeddingProvider) {
    this.db = db;
    this.provider = provider;
  }

  /**
   * Index a memory's content: generate an embedding and store it.
   * If a vector already exists for this memory_id it is replaced.
   */
  async index(memoryId: string, content: string): Promise<void> {
    const embedding = await this.provider.embed(content);
    const buffer = Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);

    this.db
      .prepare(
        `INSERT INTO memory_vectors (memory_id, embedding, model_id, dimensions)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(memory_id) DO UPDATE SET
           embedding = excluded.embedding,
           model_id = excluded.model_id,
           dimensions = excluded.dimensions`,
      )
      .run(memoryId, buffer, this.provider.modelId, this.provider.dimensions);
  }

  /**
   * Remove a vector entry for a memory.
   */
  remove(memoryId: string): void {
    this.db.prepare('DELETE FROM memory_vectors WHERE memory_id = ?').run(memoryId);
  }

  /**
   * Search for the closest vectors to a query, scoped by memory IDs.
   *
   * @param queryText  - The search query text.
   * @param candidateIds - Memory IDs to consider (pre-filtered by scope/tags).
   * @param limit      - Maximum number of results.
   * @returns Sorted array of { memoryId, relevanceScore } descending by score.
   */
  async search(
    queryText: string,
    candidateIds: string[],
    limit: number,
  ): Promise<{ memoryId: string; relevanceScore: number }[]> {
    if (candidateIds.length === 0) {
      return [];
    }

    const queryEmbedding = await this.provider.embed(queryText);

    // Load vectors for candidates
    const placeholders = candidateIds.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT memory_id, embedding, dimensions FROM memory_vectors WHERE memory_id IN (${placeholders})`)
      .all(...candidateIds) as { memory_id: string; embedding: Buffer; dimensions: number }[];

    // Score each candidate
    const scored: { memoryId: string; relevanceScore: number }[] = [];
    for (const row of rows) {
      const stored = new Float32Array(
        row.embedding.buffer,
        row.embedding.byteOffset,
        row.dimensions,
      );
      const score = cosineSimilarity(queryEmbedding, stored);
      scored.push({ memoryId: row.memory_id, relevanceScore: score });
    }

    // Sort descending by score
    scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

    return scored.slice(0, limit);
  }

  /**
   * Check whether a vector exists for a given memory ID.
   */
  has(memoryId: string): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM memory_vectors WHERE memory_id = ?')
      .get(memoryId) as { '1': number } | undefined;
    return row !== undefined;
  }
}

/**
 * Cosine similarity between two Float32Arrays.
 * Both vectors are assumed to be L2-normalised, so this is just a dot product,
 * but we compute the full formula for safety.
 */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}
