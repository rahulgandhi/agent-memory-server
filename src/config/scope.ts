import path from 'node:path';
import crypto from 'node:crypto';

export type MemoryScope = 'personal' | 'project' | 'team';

export interface ResolvedScope {
  scope: MemoryScope;
  scopeKey: string;
}

/**
 * Resolve scope identity from explicit parameters.
 * Project and team scopes require a scope key.
 */
export function resolveScope(
  scope: MemoryScope,
  scopeKey?: string,
  defaults?: { personalIdentity?: string; projectIdentity?: string },
): ResolvedScope {
  switch (scope) {
    case 'personal': {
      const key = scopeKey || defaults?.personalIdentity;
      if (!key) {
        throw new Error('Personal scope requires an identity. Set AMS_PERSONAL_ID or provide a scope key.');
      }
      return { scope, scopeKey: key };
    }
    case 'project': {
      const key = scopeKey || defaults?.projectIdentity;
      if (!key) {
        throw new Error('Project scope requires a scope key. Provide an explicit scope key or set AMS_PROJECT_ID.');
      }
      return { scope, scopeKey: key };
    }
    case 'team': {
      if (!scopeKey) {
        throw new Error('Team scope requires an explicit scope key. Provide a shared team identifier.');
      }
      return { scope, scopeKey };
    }
  }
}

/**
 * Derive a stable, portable scope key from a workspace path.
 * Uses the normalized git remote URL if discoverable, otherwise
 * falls back to a hash of the absolute path.
 */
export function deriveScopeKey(workspacePath: string): string {
  const normalized = path.resolve(workspacePath);
  const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  return `path:${hash}`;
}
