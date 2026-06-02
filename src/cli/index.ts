#!/usr/bin/env node
import { Command } from 'commander';
import { loadConfig } from '../config/index.js';
import { startStdio } from '../transports/stdio.js';
import { startHttpServer } from '../transports/http.js';
import { handleRemember } from './remember.js';
import { handleRecall } from './recall.js';
import { handleForget } from './forget.js';
import { handleList } from './list.js';
import { handleConfirm } from './confirm.js';
import { handleEdit } from './edit.js';

const program = new Command();

program
  .name('ams')
  .description('Agent Memory Server — user-owned, portable memory for AI agents')
  .version('0.1.0');

program
  .command('serve')
  .description('Start the memory server in remote HTTP mode')
  .option('--host <host>', 'Bind host', '127.0.0.1')
  .option('--port <port>', 'Bind port', '3100')
  .option('--token <token>', 'Bearer token for authentication')
  .action(async (opts) => {
    const config = loadConfig({
      remoteHost: opts.host,
      remotePort: Number(opts.port),
      bearerToken: opts.token,
    });
    await startHttpServer(config);
  });

program
  .command('stdio')
  .description('Start the memory server in local stdio MCP mode')
  .action(async () => {
    const config = loadConfig();
    await startStdio(config);
  });

program
  .command('remember <content>')
  .description('Store a new memory')
  .option('--scope <scope>', 'Memory scope: personal, project, team', 'personal')
  .option('--scope-key <key>', 'Scope key for project or team memories')
  .option('--tags <tags>', 'Comma-separated tags')
  .action(handleRemember);

program
  .command('recall <query>')
  .description('Search for relevant memories')
  .option('--scope <scope>', 'Filter by scope')
  .option('--scope-key <key>', 'Filter by scope key')
  .option('--tags <tags>', 'Filter by tags (comma-separated)')
  .option('--limit <n>', 'Maximum results', '10')
  .option('--json', 'Output as JSON')
  .action(handleRecall);

program
  .command('forget <id>')
  .description('Remove a memory from future recall')
  .action(handleForget);

program
  .command('list')
  .description('List stored memories')
  .option('--scope <scope>', 'Filter by scope', 'personal')
  .option('--scope-key <key>', 'Filter by scope key')
  .option('--tags <tags>', 'Filter by tags (comma-separated)')
  .option('--stale', 'Show only stale/low-confidence memories')
  .option('--json', 'Output as JSON')
  .action(handleList);

program
  .command('confirm <id>')
  .description('Confirm a memory to refresh its confidence')
  .action(handleConfirm);

program
  .command('edit <id> <content>')
  .description('Edit a memory\'s content')
  .action(handleEdit);

program.parse();
