import { describe, it, expect } from 'vitest';
import { formatMemory, formatMemoryList, formatRecallResults } from '../../src/cli/format.js';
import type { Memory, RecallResult } from '../../src/domain/types.js';

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    content: 'Test memory content',
    scope: 'personal',
    scopeKey: 'alice',
    tags: ['test'],
    confidence: 0.95,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastAccessedAt: null,
    accessCount: 0,
    source: 'cli',
    forgotten: false,
    ...overrides,
  };
}

describe('formatMemory', () => {
  it('includes truncated id, scope, scopeKey, and confidence', () => {
    const output = formatMemory(makeMemory());
    expect(output).toContain('aaaaaaaa');
    expect(output).toContain('[personal:alice]');
    expect(output).toContain('confidence:95%');
    expect(output).toContain('Test memory content');
  });

  it('shows [LOW] indicator when confidence < 0.5', () => {
    const output = formatMemory(makeMemory({ confidence: 0.3 }));
    expect(output).toContain('[LOW]');
    expect(output).toContain('confidence:30%');
  });

  it('does not show [LOW] when confidence >= 0.5', () => {
    const output = formatMemory(makeMemory({ confidence: 0.8 }));
    expect(output).not.toContain('[LOW]');
  });

  it('shows tags', () => {
    const output = formatMemory(makeMemory({ tags: ['api', 'architecture'] }));
    expect(output).toContain('tags:api,architecture');
  });

  it('omits tags section when no tags', () => {
    const output = formatMemory(makeMemory({ tags: [] }));
    expect(output).not.toContain('tags:');
  });

  it('returns valid JSON in json mode', () => {
    const memory = makeMemory();
    const output = formatMemory(memory, { json: true });
    const parsed = JSON.parse(output);
    expect(parsed.id).toBe(memory.id);
    expect(parsed.content).toBe(memory.content);
    expect(parsed.scope).toBe(memory.scope);
  });

  it('truncates long content in human mode', () => {
    const longContent = 'x'.repeat(200);
    const output = formatMemory(makeMemory({ content: longContent }));
    expect(output.length).toBeLessThan(longContent.length + 200);
    expect(output).toContain('…');
  });
});

describe('formatMemoryList', () => {
  it('returns empty message when no memories', () => {
    const output = formatMemoryList([]);
    expect(output).toBe('No memories found.');
  });

  it('formats multiple memories separated by blank lines', () => {
    const memories = [makeMemory(), makeMemory({ id: 'bbbbbbbb-0000-0000-0000-000000000000' })];
    const output = formatMemoryList(memories);
    expect(output).toContain('aaaaaaaa');
    expect(output).toContain('bbbbbbbb');
  });

  it('returns valid JSON array in json mode', () => {
    const memories = [makeMemory(), makeMemory({ id: 'bbbbbbbb-0000-0000-0000-000000000000' })];
    const output = formatMemoryList(memories, { json: true });
    const parsed = JSON.parse(output);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].id).toBe(memories[0].id);
  });
});

describe('formatRecallResults', () => {
  it('returns empty message when no results', () => {
    const output = formatRecallResults([]);
    expect(output).toBe('No matching memories found.');
  });

  it('shows relevance score', () => {
    const results: RecallResult[] = [
      { memory: makeMemory(), relevanceScore: 0.87 },
    ];
    const output = formatRecallResults(results);
    expect(output).toContain('relevance:87%');
  });

  it('shows [CONFLICT] marker when present', () => {
    const results: RecallResult[] = [
      {
        memory: makeMemory(),
        relevanceScore: 0.9,
        conflictMarker: { conflictsWith: ['other-id'], reason: 'contradictory scope' },
      },
    ];
    const output = formatRecallResults(results);
    expect(output).toContain('[CONFLICT]');
    expect(output).toContain('contradictory scope');
  });

  it('does not show [CONFLICT] when no marker', () => {
    const results: RecallResult[] = [
      { memory: makeMemory(), relevanceScore: 0.9 },
    ];
    const output = formatRecallResults(results);
    expect(output).not.toContain('[CONFLICT]');
  });

  it('returns valid JSON in json mode', () => {
    const results: RecallResult[] = [
      { memory: makeMemory(), relevanceScore: 0.87 },
    ];
    const output = formatRecallResults(results, { json: true });
    const parsed = JSON.parse(output);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].memory.id).toBe(results[0].memory.id);
    expect(parsed[0].relevanceScore).toBe(0.87);
  });
});
