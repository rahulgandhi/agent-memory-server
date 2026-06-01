import { describe, it, expect } from 'vitest';
import { resolveScope, deriveScopeKey } from '../../src/config/scope.js';

describe('resolveScope', () => {
  it('resolves personal scope with explicit key', () => {
    const result = resolveScope('personal', 'alice');
    expect(result).toEqual({ scope: 'personal', scopeKey: 'alice' });
  });

  it('resolves personal scope with default identity', () => {
    const result = resolveScope('personal', undefined, { personalIdentity: 'bob' });
    expect(result).toEqual({ scope: 'personal', scopeKey: 'bob' });
  });

  it('throws for personal scope without identity', () => {
    expect(() => resolveScope('personal', undefined, {})).toThrow('Personal scope requires an identity');
  });

  it('resolves project scope with explicit key', () => {
    const result = resolveScope('project', 'my-project');
    expect(result).toEqual({ scope: 'project', scopeKey: 'my-project' });
  });

  it('resolves project scope with default identity', () => {
    const result = resolveScope('project', undefined, { projectIdentity: 'default-project' });
    expect(result).toEqual({ scope: 'project', scopeKey: 'default-project' });
  });

  it('throws for project scope without key', () => {
    expect(() => resolveScope('project')).toThrow('Project scope requires a scope key');
  });

  it('resolves team scope with explicit key', () => {
    const result = resolveScope('team', 'team-alpha');
    expect(result).toEqual({ scope: 'team', scopeKey: 'team-alpha' });
  });

  it('throws for team scope without explicit key', () => {
    expect(() => resolveScope('team')).toThrow('Team scope requires an explicit scope key');
  });

  it('explicit key always wins over default', () => {
    const result = resolveScope('personal', 'explicit', { personalIdentity: 'default' });
    expect(result).toEqual({ scope: 'personal', scopeKey: 'explicit' });
  });

  it('resolves all three scopes with distinct keys', () => {
    const personal = resolveScope('personal', 'user1');
    const project = resolveScope('project', 'proj1');
    const team = resolveScope('team', 'team1');

    expect(personal.scopeKey).not.toBe(project.scopeKey);
    expect(project.scopeKey).not.toBe(team.scopeKey);
    expect(personal.scopeKey).not.toBe(team.scopeKey);
  });
});

describe('deriveScopeKey', () => {
  it('returns a path-prefixed key', () => {
    const key = deriveScopeKey('/home/user/project');
    expect(key).toMatch(/^path:[a-f0-9]{16}$/);
  });

  it('returns consistent key for the same path', () => {
    const key1 = deriveScopeKey('/home/user/project');
    const key2 = deriveScopeKey('/home/user/project');
    expect(key1).toBe(key2);
  });

  it('returns different keys for different paths', () => {
    const key1 = deriveScopeKey('/home/user/project-a');
    const key2 = deriveScopeKey('/home/user/project-b');
    expect(key1).not.toBe(key2);
  });
});
