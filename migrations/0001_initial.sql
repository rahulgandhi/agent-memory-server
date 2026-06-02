-- Initial schema for agent-memory-server
-- Migration: 0001_initial

CREATE TABLE IF NOT EXISTS memories (
  id            TEXT PRIMARY KEY NOT NULL,
  content       TEXT NOT NULL,
  scope         TEXT NOT NULL CHECK (scope IN ('personal', 'project', 'team')),
  scope_key     TEXT NOT NULL,
  tags          TEXT NOT NULL DEFAULT '[]',
  confidence    REAL NOT NULL DEFAULT 1.0 CHECK (confidence >= 0.0 AND confidence <= 1.0),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  last_accessed_at TEXT,
  access_count  INTEGER NOT NULL DEFAULT 0,
  source        TEXT,
  forgotten     INTEGER NOT NULL DEFAULT 0 CHECK (forgotten IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_memories_scope ON memories (scope, scope_key);
CREATE INDEX IF NOT EXISTS idx_memories_forgotten ON memories (forgotten);
