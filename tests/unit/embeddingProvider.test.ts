import { describe, it, expect } from 'vitest';
import { TestEmbeddingProvider } from '../../src/embeddings/testEmbeddingProvider.js';
import { LocalEmbeddingProvider } from '../../src/embeddings/localEmbeddingProvider.js';

describe('TestEmbeddingProvider', () => {
  const provider = new TestEmbeddingProvider();

  it('returns vectors of the correct dimension', async () => {
    const vec = await provider.embed('hello world');
    expect(vec).toBeInstanceOf(Float32Array);
    expect(vec.length).toBe(provider.dimensions);
  });

  it('returns deterministic results for identical input', async () => {
    const a = await provider.embed('hello world');
    const b = await provider.embed('hello world');
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('returns different vectors for different input', async () => {
    const a = await provider.embed('cats');
    const b = await provider.embed('quantum physics');
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  it('produces L2-normalised vectors', async () => {
    const vec = await provider.embed('test normalisation');
    let norm = 0;
    for (let i = 0; i < vec.length; i++) {
      norm += vec[i] * vec[i];
    }
    expect(Math.sqrt(norm)).toBeCloseTo(1.0, 4);
  });

  it('embedBatch returns one vector per input', async () => {
    const vecs = await provider.embedBatch(['a', 'b', 'c']);
    expect(vecs).toHaveLength(3);
    for (const v of vecs) {
      expect(v.length).toBe(provider.dimensions);
    }
  });

  it('has a stable model ID', () => {
    expect(provider.modelId).toBe('test-deterministic-v1');
  });
});

describe('LocalEmbeddingProvider', () => {
  const provider = new LocalEmbeddingProvider();

  it('returns vectors of the correct dimension', async () => {
    const vec = await provider.embed('typescript is great');
    expect(vec).toBeInstanceOf(Float32Array);
    expect(vec.length).toBe(provider.dimensions);
  });

  it('returns deterministic results for identical input', async () => {
    const a = await provider.embed('hello world');
    const b = await provider.embed('hello world');
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('produces L2-normalised vectors', async () => {
    const vec = await provider.embed('normalise me');
    let norm = 0;
    for (let i = 0; i < vec.length; i++) {
      norm += vec[i] * vec[i];
    }
    expect(Math.sqrt(norm)).toBeCloseTo(1.0, 4);
  });

  it('handles empty text without error', async () => {
    const vec = await provider.embed('');
    expect(vec.length).toBe(provider.dimensions);
    // All zeros is valid for empty text (norm = 0)
  });

  it('has a stable model ID', () => {
    expect(provider.modelId).toBe('local-tfidf-v1');
  });
});
