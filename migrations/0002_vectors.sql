-- Vector storage for semantic search
-- Migration: 0002_vectors

CREATE TABLE IF NOT EXISTS memory_vectors (
  memory_id   TEXT PRIMARY KEY NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  embedding   BLOB NOT NULL,
  model_id    TEXT NOT NULL,
  dimensions  INTEGER NOT NULL CHECK (dimensions > 0)
);

CREATE INDEX IF NOT EXISTS idx_memory_vectors_model ON memory_vectors (model_id);
