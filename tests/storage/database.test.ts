import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { openDatabase, closeDatabase } from '../../src/storage/database.js';
import { applyMigrations, getAppliedMigrations } from '../../src/storage/migrations.js';

describe('database', () => {
  let dbPath: string;
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-test-'));
    dbPath = path.join(tmpDir, 'test.db');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates a new database file with restrictive permissions', () => {
    const db = openDatabase(dbPath);
    expect(fs.existsSync(dbPath)).toBe(true);
    const stat = fs.statSync(dbPath);
    // 0o600 = owner read/write only (on non-Windows)
    if (process.platform !== 'win32') {
      expect(stat.mode & 0o777).toBe(0o600);
    }
    closeDatabase(db);
  });

  it('applies the initial migration exactly once', () => {
    const db = openDatabase(dbPath);
    applyMigrations(db);

    const applied = getAppliedMigrations(db);
    expect(applied).toContain('0001_initial');

    // Running again should not duplicate
    applyMigrations(db);
    const appliedAgain = getAppliedMigrations(db);
    const count = appliedAgain.filter((n: string) => n === '0001_initial').length;
    expect(count).toBe(1);

    closeDatabase(db);
  });

  it('creates the memories table after migration', () => {
    const db = openDatabase(dbPath);
    applyMigrations(db);

    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='memories'"
    ).all();
    expect(tables).toHaveLength(1);

    closeDatabase(db);
  });

  it('creates the migrations tracking table', () => {
    const db = openDatabase(dbPath);
    applyMigrations(db);

    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='_migrations'"
    ).all();
    expect(tables).toHaveLength(1);

    closeDatabase(db);
  });

  it('preserves migration state when reopening the database', () => {
    const db1 = openDatabase(dbPath);
    applyMigrations(db1);
    closeDatabase(db1);

    const db2 = openDatabase(dbPath);
    const applied = getAppliedMigrations(db2);
    expect(applied).toContain('0001_initial');
    closeDatabase(db2);
  });
});
