import { describe, it, expect } from 'vitest';
import { annotateConflicts } from '../../src/domain/conflicts.js';
import type { Memory, RecallResult } from '../../src/domain/types.js';

function makeResult(overrides: { id?: string; scope?: string; scopeKey?: string; relevanceScore?: number }): RecallResult {
  const now = new Date().toISOString();
  const memory: Memory = {
    id: overrides.id ?? 'mem-1',
    content: 'test',
    scope: (overrides.scope ?? 'personal') as Memory['scope'],
    scopeKey: overrides.scopeKey ?? 'alice',
    tags: [],
    confidence: 1.0,
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: null,
    accessCount: 0,
    source: null,
    forgotten: false,
  };
  return {
    memory,
    relevanceScore: overrides.relevanceScore ?? 0.8,
  };
}

describe('annotateConflicts', () => {
  it('flags two memories from different scopes with high relevance as conflicts', () => {
    const results = [
      makeResult({ id: 'a', scope: 'personal', scopeKey: 'alice', relevanceScore: 0.9 }),
      makeResult({ id: 'b', scope: 'team', scopeKey: 'team-1', relevanceScore: 0.8 }),
    ];

    const annotated = annotateConflicts(results);

    expect(annotated[0].conflictMarker).toBeDefined();
    expect(annotated[0].conflictMarker!.conflictsWith).toContain('b');
    expect(annotated[1].conflictMarker).toBeDefined();
    expect(annotated[1].conflictMarker!.conflictsWith).toContain('a');
  });

  it('does NOT flag two memories from the same scope as conflicts', () => {
    const results = [
      makeResult({ id: 'a', scope: 'personal', scopeKey: 'alice', relevanceScore: 0.9 }),
      makeResult({ id: 'b', scope: 'personal', scopeKey: 'alice', relevanceScore: 0.8 }),
    ];

    const annotated = annotateConflicts(results);
    expect(annotated[0].conflictMarker).toBeUndefined();
    expect(annotated[1].conflictMarker).toBeUndefined();
  });

  it('does not flag low-relevance memories even from different scopes', () => {
    const results = [
      makeResult({ id: 'a', scope: 'personal', scopeKey: 'alice', relevanceScore: 0.1 }),
      makeResult({ id: 'b', scope: 'team', scopeKey: 'team-1', relevanceScore: 0.2 }),
    ];

    const annotated = annotateConflicts(results);
    expect(annotated[0].conflictMarker).toBeUndefined();
    expect(annotated[1].conflictMarker).toBeUndefined();
  });

  it('single result has no conflict markers', () => {
    const results = [
      makeResult({ id: 'a', scope: 'personal', scopeKey: 'alice', relevanceScore: 0.9 }),
    ];

    const annotated = annotateConflicts(results);
    expect(annotated[0].conflictMarker).toBeUndefined();
  });
});
