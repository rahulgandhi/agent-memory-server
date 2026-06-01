import BetterSqlite3 from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Open (or create) a SQLite database at the given path.
 * Ensures the parent directory exists and sets restrictive permissions.
 */
export function openDatabase(dbPath: string): BetterSqlite3.Database {
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });

  const db = new BetterSqlite3(dbPath);

  // Enable WAL mode for better concurrency
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Restrictive permissions: owner read/write only
  if (process.platform !== 'win32') {
    fs.chmodSync(dbPath, 0o600);
  }

  return db;
}

/**
 * Close a database connection safely.
 */
export function closeDatabase(db: BetterSqlite3.Database): void {
  db.close();
}
