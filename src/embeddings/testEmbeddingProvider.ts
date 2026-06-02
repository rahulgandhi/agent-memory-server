import crypto from 'node:crypto';
import type { EmbeddingProvider } from './embeddingProvider.js';

const DIMENSIONS = 64;
const MODEL_ID = 'test-deterministic-v1';

/**
 * Deterministic embedding provider for tests.
 * Produces stable vectors derived from a SHA-256 hash of the input text,
 * so identical inputs always yield identical embeddings and tests are reproducible.
 */
export class TestEmbeddingProvider implements EmbeddingProvider {
  readonly modelId = MODEL_ID;
  readonly dimensions = DIMENSIONS;

  async embed(text: string): Promise<Float32Array> {
    return deterministicEmbedding(text, DIMENSIONS);
  }

  async embedBatch(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => deterministicEmbedding(t, DIMENSIONS));
  }
}

/**
 * Generate a deterministic embedding by hashing text with SHA-256 and
 * spreading the digest bytes across a Float32Array, then L2-normalising.
 */
function deterministicEmbedding(text: string, dims: number): Float32Array {
  const vec = new Float32Array(dims);

  // SHA-256 gives 32 bytes; we may need multiple rounds for larger dims.
  const roundsNeeded = Math.ceil(dims / 32);
  const bytes: number[] = [];
  for (let r = 0; r < roundsNeeded; r++) {
    const hash = crypto.createHash('sha256').update(`${r}:${text}`).digest();
    for (const b of hash) {
      bytes.push(b);
    }
  }

  for (let i = 0; i < dims; i++) {
    // Map byte [0, 255] to [-1, 1]
    vec[i] = (bytes[i] / 127.5) - 1;
  }

  // L2 normalise
  let norm = 0;
  for (let i = 0; i < dims; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) {
      vec[i] /= norm;
    }
  }

  return vec;
}
