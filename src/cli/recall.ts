import { loadConfig } from '../config/index.js';
import { resolveScope, type MemoryScope } from '../config/scope.js';
import { createServiceFromConfig } from './serviceFactory.js';
import { formatRecallResults } from './format.js';

export interface RecallOptions {
  scope?: string;
  scopeKey?: string;
  tags?: string;
  limit?: string;
  json?: boolean;
}

export async function handleRecall(query: string, opts: RecallOptions): Promise<void> {
  const config = loadConfig();
  const { service, cleanup } = createServiceFromConfig(config);

  try {
    const recallQuery: {
      query: string;
      scope?: MemoryScope;
      scopeKey?: string;
      tags?: string[];
      limit?: number;
    } = {
      query,
      limit: opts.limit ? Number(opts.limit) : 10,
    };

    if (opts.scope) {
      const resolved = resolveScope(opts.scope as MemoryScope, opts.scopeKey, {
        personalIdentity: config.defaultPersonalIdentity,
        projectIdentity: config.defaultProjectIdentity,
      });
      recallQuery.scope = resolved.scope;
      recallQuery.scopeKey = resolved.scopeKey;
    }

    if (opts.tags) {
      recallQuery.tags = opts.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }

    const results = await service.recall(recallQuery);
    console.log(formatRecallResults(results, { json: opts.json }));
  } finally {
    cleanup();
  }
}
