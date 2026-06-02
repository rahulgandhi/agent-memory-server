import type BetterSqlite3 from 'better-sqlite3';
import type { Config } from '../config/index.js';
import { openDatabase, closeDatabase } from '../storage/database.js';
import { applyMigrations } from '../storage/migrations.js';
import { MemoryRepository } from '../storage/memoryRepository.js';
import { RetrievalService } from '../search/retrievalService.js';
import { LocalEmbeddingProvider } from '../embeddings/localEmbeddingProvider.js';
import { MemoryService } from '../domain/memoryService.js';

export interface ServiceContext {
  db: BetterSqlite3.Database;
  repo: MemoryRepository;
  service: MemoryService;
  cleanup: () => void;
}

/**
 * Create a fully-wired MemoryService from config, opening and migrating the database.
 * Returns the service, repo (for direct queries like list), and a cleanup function.
 */
export function createServiceFromConfig(config: Config): ServiceContext {
  const db = openDatabase(config.databasePath);
  applyMigrations(db);

  const provider = new LocalEmbeddingProvider();
  const repo = new MemoryRepository(db);
  const retrieval = new RetrievalService(db, provider);
  const service = new MemoryService(repo, retrieval, provider);

  return {
    db,
    repo,
    service,
    cleanup: () => closeDatabase(db),
  };
}
