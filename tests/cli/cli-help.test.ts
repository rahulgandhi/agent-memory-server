import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const cliPath = path.resolve('src/cli/index.ts');

function runCli(...args: string[]): string {
  return execFileSync('npx', ['tsx', cliPath, ...args], {
    encoding: 'utf-8',
    timeout: 10000,
  }).trim();
}

describe('CLI help', () => {
  it('renders available top-level commands without initializing storage', () => {
    const output = runCli('--help');
    expect(output).toContain('ams');
    expect(output).toContain('serve');
    expect(output).toContain('stdio');
    expect(output).toContain('remember');
    expect(output).toContain('recall');
    expect(output).toContain('forget');
    expect(output).toContain('list');
    expect(output).toContain('confirm');
    expect(output).toContain('edit');
  });

  it('shows version', () => {
    const output = runCli('--version');
    expect(output).toBe('0.1.0');
  });
});
