/**
 * Provider interface for generating text embeddings.
 * Implementations can range from deterministic hashing (tests)
 * to local TF-IDF to remote model APIs.
 */
export interface EmbeddingProvider {
  /** Unique identifier for this provider / model combination. */
  readonly modelId: string;

  /** Number of dimensions produced by this provider. */
  readonly dimensions: number;

  /** Generate an embedding vector for a single text. */
  embed(text: string): Promise<Float32Array>;

  /** Generate embeddings for multiple texts (batch). */
  embedBatch(texts: string[]): Promise<Float32Array[]>;
}
