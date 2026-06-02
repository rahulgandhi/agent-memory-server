import { loadConfig } from '../config/index.js';
import { resolveScope, type MemoryScope } from '../config/scope.js';
import { computeConfidence } from '../domain/confidence.js';
import { createServiceFromConfig } from './serviceFactory.js';
import { formatMemoryList } from './format.js';

export interface ListOptions {
  scope?: string;
  scopeKey?: string;
  tags?: string;
  stale?: boolean;
  json?: boolean;
}

export async function handleList(opts: ListOptions): Promise<void> {
  const config = loadConfig();
  const { repo, cleanup } = createServiceFromConfig(config);

  try {
    const scope = (opts.scope ?? 'personal') as MemoryScope;
    const resolved = resolveScope(scope, opts.scopeKey, {
      personalIdentity: config.defaultPersonalIdentity,
      projectIdentity: config.defaultProjectIdentity,
    });

    let memories = repo.findByScope(resolved.scope, resolved.scopeKey);

    // Apply confidence decay for display
    const now = new Date();
    memories = memories.map((m) => ({
      ...m,
      confidence: computeConfidence(m, now),
    }));

    // Filter by tags
    if (opts.tags) {
      const filterTags = opts.tags.split(',').map((t) => t.trim()).filter(Boolean);
      memories = memories.filter((m) =>
        filterTags.some((tag) => m.tags.includes(tag)),
      );
    }

    // Filter stale (low confidence < 0.5)
    if (opts.stale) {
      memories = memories.filter((m) => m.confidence < 0.5);
    }

    console.log(formatMemoryList(memories, { json: opts.json }));
  } finally {
    cleanup();
  }
}
