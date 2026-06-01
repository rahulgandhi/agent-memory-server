import { loadConfig } from '../config/index.js';
import { resolveScope, type MemoryScope } from '../config/scope.js';
import { createServiceFromConfig } from './serviceFactory.js';
import { formatMemory } from './format.js';

export interface RememberOptions {
  scope?: string;
  scopeKey?: string;
  tags?: string;
}

export async function handleRemember(content: string, opts: RememberOptions): Promise<void> {
  const config = loadConfig();
  const { service, cleanup } = createServiceFromConfig(config);

  try {
    const scope = (opts.scope ?? 'personal') as MemoryScope;
    const resolved = resolveScope(scope, opts.scopeKey, {
      personalIdentity: config.defaultPersonalIdentity,
      projectIdentity: config.defaultProjectIdentity,
    });

    const tags = opts.tags ? opts.tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined;

    const memory = await service.remember({
      content,
      scope: resolved.scope,
      scopeKey: resolved.scopeKey,
      tags,
      source: 'cli',
    });

    console.log(formatMemory(memory));
  } finally {
    cleanup();
  }
}
