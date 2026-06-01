import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig } from '../../src/config/index.js';

describe('loadConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Clear AMS env vars
    delete process.env['AMS_DATABASE_PATH'];
    delete process.env['AMS_HOST'];
    delete process.env['AMS_PORT'];
    delete process.env['AMS_TOKEN'];
    delete process.env['AMS_PERSONAL_ID'];
    delete process.env['AMS_PROJECT_ID'];
    delete process.env['AMS_EMBEDDING_PROVIDER'];
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('resolves defaults when no environment overrides are present', () => {
    const config = loadConfig();
    expect(config.databasePath).toContain('agent-memory-server');
    expect(config.databasePath).toContain('memories.db');
    expect(config.remoteHost).toBe('127.0.0.1');
    expect(config.remotePort).toBe(3100);
    expect(config.bearerToken).toBeUndefined();
    expect(config.defaultPersonalIdentity).toBeTruthy();
    expect(config.embeddingProvider).toBe('local');
  });

  it('accepts explicit database path, port, host, and token values', () => {
    const config = loadConfig({
      databasePath: '/tmp/test.db',
      remoteHost: '0.0.0.0',
      remotePort: 8080,
      bearerToken: 'test-token-123',
    });
    expect(config.databasePath).toBe('/tmp/test.db');
    expect(config.remoteHost).toBe('0.0.0.0');
    expect(config.remotePort).toBe(8080);
    expect(config.bearerToken).toBe('test-token-123');
  });

  it('reads values from environment variables', () => {
    process.env['AMS_DATABASE_PATH'] = '/env/path.db';
    process.env['AMS_HOST'] = '192.168.1.1';
    process.env['AMS_PORT'] = '9090';
    process.env['AMS_TOKEN'] = 'env-token';

    const config = loadConfig();
    expect(config.databasePath).toBe('/env/path.db');
    expect(config.remoteHost).toBe('192.168.1.1');
    expect(config.remotePort).toBe(9090);
    expect(config.bearerToken).toBe('env-token');
  });

  it('environment variables take precedence over overrides', () => {
    process.env['AMS_DATABASE_PATH'] = '/env/path.db';
    const config = loadConfig({ databasePath: '/override/path.db' });
    expect(config.databasePath).toBe('/env/path.db');
  });

  it('fails with a clear validation error for invalid port', () => {
    expect(() => loadConfig({ remotePort: 99999 })).toThrow();
  });

  it('fails with a clear validation error for port 0', () => {
    expect(() => loadConfig({ remotePort: 0 })).toThrow();
  });

  it('ignores malformed port environment variable', () => {
    process.env['AMS_PORT'] = 'not-a-number';
    const config = loadConfig();
    expect(config.remotePort).toBe(3100);
  });
});
