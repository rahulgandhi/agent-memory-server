import { z } from 'zod';
import path from 'node:path';
import os from 'node:os';

const configSchema = z.object({
  databasePath: z.string().min(1),
  remoteHost: z.string().default('127.0.0.1'),
  remotePort: z.number().int().min(1).max(65535).default(3100),
  bearerToken: z.string().optional(),
  defaultPersonalIdentity: z.string().default(() => os.userInfo().username || 'default'),
  defaultProjectIdentity: z.string().optional(),
  embeddingProvider: z.string().default('local'),
});

export type Config = z.infer<typeof configSchema>;

function defaultDatabasePath(): string {
  const dataDir = process.env['XDG_DATA_HOME'] || path.join(os.homedir(), '.local', 'share');
  return path.join(dataDir, 'agent-memory-server', 'memories.db');
}

export function loadConfig(overrides: Partial<Record<string, unknown>> = {}): Config {
  const raw = {
    databasePath: process.env['AMS_DATABASE_PATH'] || overrides['databasePath'] || defaultDatabasePath(),
    remoteHost: process.env['AMS_HOST'] || overrides['remoteHost'] || '127.0.0.1',
    remotePort: toNumber(process.env['AMS_PORT']) ?? overrides['remotePort'] ?? 3100,
    bearerToken: process.env['AMS_TOKEN'] || overrides['bearerToken'] || undefined,
    defaultPersonalIdentity: process.env['AMS_PERSONAL_ID'] || overrides['defaultPersonalIdentity'] || undefined,
    defaultProjectIdentity: process.env['AMS_PROJECT_ID'] || overrides['defaultProjectIdentity'] || undefined,
    embeddingProvider: process.env['AMS_EMBEDDING_PROVIDER'] || overrides['embeddingProvider'] || 'local',
  };

  return configSchema.parse(raw);
}

function toNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (Number.isNaN(n)) return undefined;
  return n;
}
