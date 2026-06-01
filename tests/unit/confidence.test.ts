import { describe, it, expect } from 'vitest';
import { computeConfidence } from '../../src/domain/confidence.js';
import type { Memory } from '../../src/domain/types.js';

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  const now = new Date().toISOString();
  return {
    id: 'mem-1',
    content: 'test content',
    scope: 'personal',
    scopeKey: 'alice',
    tags: [],
    confidence: 1.0,
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: null,
    accessCount: 0,
    source: null,
    forgotten: false,
    ...overrides,
  };
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

describe('computeConfidence', () => {
  it('returns ≈ 1.0 for a memory created just now', () => {
    const memory = makeMemory();
    const confidence = computeConfidence(memory);
    expect(confidence).toBeCloseTo(1.0, 2);
  });

  it('decays confidence for a 30-day-old memory with no access', () => {
    const memory = makeMemory({
      createdAt: daysAgo(30),
      updatedAt: daysAgo(30),
    });
    const confidence = computeConfidence(memory);
    // exp(-0.05 * 30) ≈ 0.223
    expect(confidence).toBeLessThan(0.3);
    expect(confidence).toBeGreaterThan(0.1);
  });

  it('recently accessed memory has higher confidence than untouched one', () => {
    const old = makeMemory({
      createdAt: daysAgo(30),
      updatedAt: daysAgo(30),
    });
    const accessed = makeMemory({
      createdAt: daysAgo(30),
      updatedAt: daysAgo(30),
      lastAccessedAt: daysAgo(2),
    });

    const oldConfidence = computeConfidence(old);
    const accessedConfidence = computeConfidence(accessed);

    expect(accessedConfidence).toBeGreaterThan(oldConfidence);
  });

  it('never drops below the floor of 0.1', () => {
    const memory = makeMemory({
      createdAt: daysAgo(365),
      updatedAt: daysAgo(365),
    });
    const confidence = computeConfidence(memory);
    expect(confidence).toBe(0.1);
  });

  it('confirmed memory (confidence reset to 1.0) returns full confidence', () => {
    const memory = makeMemory({
      confidence: 1.0,
      updatedAt: new Date().toISOString(), // confirm resets updatedAt to now
    });
    const confidence = computeConfidence(memory);
    expect(confidence).toBeCloseTo(1.0, 2);
  });
});
