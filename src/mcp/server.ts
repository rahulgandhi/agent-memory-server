import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type BetterSqlite3 from 'better-sqlite3';
import { openDatabase, closeDatabase } from '../storage/database.js';
import { applyMigrations } from '../storage/migrations.js';
import { MemoryRepository } from '../storage/memoryRepository.js';
import { RetrievalService } from '../search/retrievalService.js';
import { LocalEmbeddingProvider } from '../embeddings/localEmbeddingProvider.js';
import { MemoryService } from '../domain/memoryService.js';
import type { Config } from '../config/index.js';
import { registerTools } from './tools.js';

export interface MemoryServer {
  server: McpServer;
  cleanup: () => void;
}

/**
 * Create a fully-wired MCP server with all memory tools registered.
 */
export function createMemoryServer(config: Config): MemoryServer {
  const db = openDatabase(config.databasePath);
  applyMigrations(db);

  const provider = new LocalEmbeddingProvider();
  const repo = new MemoryRepository(db);
  const retrieval = new RetrievalService(db, provider);
  const service = new MemoryService(repo, retrieval, provider);

  const server = new McpServer({ name: 'agent-memory-server', version: '0.1.0' });
  registerTools(server, service, config);

  return {
    server,
    cleanup: () => closeDatabase(db),
  };
}

export interface TestMemoryServerDeps {
  db: BetterSqlite3.Database;
  config: Config;
}

/**
 * Create a server with externally-managed dependencies (for tests).
 */
export function createTestMemoryServer(deps: TestMemoryServerDeps): McpServer {
  const { db, config } = deps;
  const provider = new LocalEmbeddingProvider();
  const repo = new MemoryRepository(db);
  const retrieval = new RetrievalService(db, provider);
  const service = new MemoryService(repo, retrieval, provider);

  const server = new McpServer({ name: 'agent-memory-server', version: '0.1.0' });
  registerTools(server, service, config);

  return server;
}
