import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type BetterSqlite3 from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

/**
 * Ensure the migration tracking table exists.
 */
function ensureMigrationsTable(db: BetterSqlite3.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name       TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
}

/**
 * Return the list of already-applied migration names.
 */
export function getAppliedMigrations(db: BetterSqlite3.Database): string[] {
  ensureMigrationsTable(db);
  const rows = db.prepare('SELECT name FROM _migrations ORDER BY name').all() as { name: string }[];
  return rows.map((r) => r.name);
}

/**
 * Load SQL migration files from the migrations directory, sorted by name.
 */
function loadMigrationFiles(): { name: string; sql: string }[] {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return [];
  }

  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({
      name: f.replace(/\.sql$/, ''),
      sql: fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf-8'),
    }));
}

/**
 * Apply all pending migrations inside a transaction.
 */
export function applyMigrations(db: BetterSqlite3.Database): void {
  ensureMigrationsTable(db);

  const applied = new Set(getAppliedMigrations(db));
  const migrations = loadMigrationFiles();

  const pending = migrations.filter((m) => !applied.has(m.name));
  if (pending.length === 0) return;

  const applyAll = db.transaction(() => {
    const insert = db.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)');
    for (const m of pending) {
      db.exec(m.sql);
      insert.run(m.name, new Date().toISOString());
    }
  });

  applyAll();
}
