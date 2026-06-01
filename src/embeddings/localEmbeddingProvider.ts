import type { EmbeddingProvider } from './embeddingProvider.js';

const DIMENSIONS = 64;
const MODEL_ID = 'local-tfidf-v1';

/**
 * A simple bag-of-words / term-frequency embedding provider that runs entirely
 * in-process with no model downloads. Uses deterministic hashing of word tokens
 * to fixed vector dimensions and normalises the result so cosine similarity works.
 *
 * This is intentionally low-quality — the provider boundary exists so a real
 * model (transformers.js, ONNX, remote API) can be swapped in later.
 */
export class LocalEmbeddingProvider implements EmbeddingProvider {
  readonly modelId = MODEL_ID;
  readonly dimensions = DIMENSIONS;

  async embed(text: string): Promise<Float32Array> {
    return computeEmbedding(text, DIMENSIONS);
  }

  async embedBatch(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => computeEmbedding(t, DIMENSIONS));
  }
}

/**
 * Tokenise text into lowercase alphanumeric words.
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Simple FNV-1a–inspired hash that maps a string to a non-negative integer.
 */
function hashToken(token: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0; // unsigned
}

/**
 * Build a normalised embedding by hashing tokens into buckets and applying L2 norm.
 */
function computeEmbedding(text: string, dims: number): Float32Array {
  const vec = new Float32Array(dims);
  const tokens = tokenize(text);

  for (const token of tokens) {
    const bucket = hashToken(token) % dims;
    // Use a second hash bit to decide sign, reducing collisions.
    const sign = hashToken(token + '_sign') % 2 === 0 ? 1 : -1;
    vec[bucket] += sign;
  }

  // L2 normalise so cosine similarity = dot product.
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
