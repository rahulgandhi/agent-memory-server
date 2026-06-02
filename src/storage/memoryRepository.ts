import crypto from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type { Memory, CreateMemoryInput } from '../domain/types.js';
import type { MemoryScope } from '../config/scope.js';

const VALID_SCOPES: ReadonlySet<string> = new Set(['personal', 'project', 'team']);

interface MemoryRow {
  id: string;
  content: string;
  scope: string;
  scope_key: string;
  tags: string;
  confidence: number;
  created_at: string;
  updated_at: string;
  last_accessed_at: string | null;
  access_count: number;
  source: string | null;
  forgotten: number;
}

function rowToMemory(row: MemoryRow): Memory {
  return {
    id: row.id,
    content: row.content,
    scope: row.scope as MemoryScope,
    scopeKey: row.scope_key,
    tags: JSON.parse(row.tags) as string[],
    confidence: row.confidence,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at,
    accessCount: row.access_count,
    source: row.source,
    forgotten: row.forgotten === 1,
  };
}

function validateInput(input: CreateMemoryInput): void {
  if (!input.content || input.content.trim().length === 0) {
    throw new Error('Memory content must not be empty');
  }
  if (!VALID_SCOPES.has(input.scope)) {
    throw new Error(`Invalid scope: ${input.scope}. Must be one of: personal, project, team`);
  }
  if (!input.scopeKey || input.scopeKey.trim().length === 0) {
    throw new Error('Memory scopeKey must not be empty');
  }
}

export interface UpdateMemoryInput {
  content?: string;
  tags?: string[];
  confidence?: number;
}

export class MemoryRepository {
  private db: BetterSqlite3.Database;

  constructor(db: BetterSqlite3.Database) {
    this.db = db;
  }

  create(input: CreateMemoryInput): Memory {
    validateInput(input);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const tags = JSON.stringify(input.tags ?? []);

    this.db
      .prepare(
        `INSERT INTO memories (id, content, scope, scope_key, tags, confidence, created_at, updated_at, last_accessed_at, access_count, source, forgotten)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.content, input.scope, input.scopeKey, tags, 1.0, now, now, null, 0, input.source ?? null, 0);

    return this.getById(id, { includeForgotten: true })!;
  }

  getById(id: string, opts?: { includeForgotten?: boolean }): Memory | null {
    const includeForgotten = opts?.includeForgotten ?? false;
    const sql = includeForgotten
      ? 'SELECT * FROM memories WHERE id = ?'
      : 'SELECT * FROM memories WHERE id = ? AND forgotten = 0';

    const row = this.db.prepare(sql).get(id) as MemoryRow | undefined;
    return row ? rowToMemory(row) : null;
  }

  findByScope(scope: MemoryScope, scopeKey: string, opts?: { includeForgotten?: boolean }): Memory[] {
    const includeForgotten = opts?.includeForgotten ?? false;
    const sql = includeForgotten
      ? 'SELECT * FROM memories WHERE scope = ? AND scope_key = ? ORDER BY created_at DESC'
      : 'SELECT * FROM memories WHERE scope = ? AND scope_key = ? AND forgotten = 0 ORDER BY created_at DESC';

    const rows = this.db.prepare(sql).all(scope, scopeKey) as MemoryRow[];
    return rows.map(rowToMemory);
  }

  update(id: string, input: UpdateMemoryInput): Memory {
    const existing = this.getById(id, { includeForgotten: true });
    if (!existing) {
      throw new Error(`Memory not found: ${id}`);
    }

    const now = new Date().toISOString();
    const content = input.content ?? existing.content;
    const tags = input.tags !== undefined ? JSON.stringify(input.tags) : JSON.stringify(existing.tags);
    const confidence = input.confidence ?? existing.confidence;

    this.db
      .prepare('UPDATE memories SET content = ?, tags = ?, confidence = ?, updated_at = ? WHERE id = ?')
      .run(content, tags, confidence, now, id);

    return this.getById(id, { includeForgotten: true })!;
  }

  markAccessed(id: string): Memory {
    const existing = this.getById(id, { includeForgotten: true });
    if (!existing) {
      throw new Error(`Memory not found: ${id}`);
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE memories SET last_accessed_at = ?, access_count = access_count + 1 WHERE id = ?')
      .run(now, id);

    return this.getById(id, { includeForgotten: true })!;
  }

  confirm(id: string): Memory {
    return this.update(id, { confidence: 1.0 });
  }

  forget(id: string): void {
    const existing = this.getById(id, { includeForgotten: true });
    if (!existing) {
      throw new Error(`Memory not found: ${id}`);
    }

    const now = new Date().toISOString();
    this.db.prepare('UPDATE memories SET forgotten = 1, updated_at = ? WHERE id = ?').run(now, id);
  }
}
