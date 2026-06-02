import type { RecallResult, ConflictMarker } from './types.js';

const DEFAULT_RELEVANCE_THRESHOLD = 0.3;

/**
 * Annotate recall results with conflict markers.
 * Two memories are considered conflicting when they come from different scopes
 * and both have relevance above the threshold.
 */
export function annotateConflicts(
  results: RecallResult[],
  relevanceThreshold: number = DEFAULT_RELEVANCE_THRESHOLD,
): RecallResult[] {
  const highRelevance = results.filter((r) => r.relevanceScore >= relevanceThreshold);

  // Group high-relevance results by scope
  const scopeGroups = new Map<string, RecallResult[]>();
  for (const result of highRelevance) {
    const key = `${result.memory.scope}:${result.memory.scopeKey}`;
    let group = scopeGroups.get(key);
    if (!group) {
      group = [];
      scopeGroups.set(key, group);
    }
    group.push(result);
  }

  // No cross-scope conflicts if all high-relevance memories share one scope
  if (scopeGroups.size < 2) {
    return results;
  }

  // Collect the IDs of all high-relevance memories across different scopes
  const conflictingIds = new Set(highRelevance.map((r) => r.memory.id));

  return results.map((result) => {
    if (!conflictingIds.has(result.memory.id)) {
      return result;
    }

    const otherIds = highRelevance
      .filter((r) => r.memory.id !== result.memory.id)
      .map((r) => r.memory.id);

    const marker: ConflictMarker = {
      conflictsWith: otherIds,
      reason: 'Multiple scopes contain relevant memories for this query',
    };

    return { ...result, conflictMarker: marker };
  });
}
