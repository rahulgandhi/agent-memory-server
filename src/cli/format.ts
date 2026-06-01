import type { Memory, RecallResult } from '../domain/types.js';

/**
 * Truncate a string to a maximum length, appending '…' if truncated.
 */
function truncate(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 1) + '…';
}

/**
 * Format a confidence value as a percentage string.
 */
function confidencePct(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

/**
 * Build a human-readable header line for a memory.
 */
function memoryHeader(memory: Memory): string {
  const parts: string[] = [];

  parts.push(memory.id.slice(0, 8));

  if (memory.confidence < 0.5) {
    parts.push('[LOW]');
  }

  parts.push(`[${memory.scope}:${memory.scopeKey}]`);
  parts.push(`confidence:${confidencePct(memory.confidence)}`);

  if (memory.tags.length > 0) {
    parts.push(`tags:${memory.tags.join(',')}`);
  }

  return parts.join(' ');
}

export interface FormatOptions {
  json?: boolean;
}

/**
 * Format a single memory for display.
 */
export function formatMemory(memory: Memory, opts: FormatOptions = {}): string {
  if (opts.json) {
    return JSON.stringify(memory, null, 2);
  }

  const lines: string[] = [];
  lines.push(memoryHeader(memory));
  lines.push(`  ${truncate(memory.content, 120)}`);
  lines.push(`  created:${memory.createdAt}  updated:${memory.updatedAt}`);
  return lines.join('\n');
}

/**
 * Format a list of memories for display.
 */
export function formatMemoryList(memories: Memory[], opts: FormatOptions = {}): string {
  if (opts.json) {
    return JSON.stringify(memories, null, 2);
  }

  if (memories.length === 0) {
    return 'No memories found.';
  }

  return memories.map((m) => formatMemory(m)).join('\n\n');
}

/**
 * Format recall results with relevance scores and conflict markers.
 */
export function formatRecallResults(results: RecallResult[], opts: FormatOptions = {}): string {
  if (opts.json) {
    return JSON.stringify(results, null, 2);
  }

  if (results.length === 0) {
    return 'No matching memories found.';
  }

  return results
    .map((r) => {
      const lines: string[] = [];
      const relevance = `relevance:${Math.round(r.relevanceScore * 100)}%`;
      const conflict = r.conflictMarker ? ' [CONFLICT]' : '';
      lines.push(`${memoryHeader(r.memory)} ${relevance}${conflict}`);
      lines.push(`  ${truncate(r.memory.content, 120)}`);
      if (r.conflictMarker) {
        lines.push(`  conflict: ${r.conflictMarker.reason}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}
