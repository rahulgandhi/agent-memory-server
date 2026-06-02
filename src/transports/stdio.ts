import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Config } from '../config/index.js';
import { createMemoryServer } from '../mcp/server.js';

/**
 * Start the MCP server connected to a stdio transport.
 * All non-protocol output is sent to stderr so stdout stays clean for MCP messages.
 */
export async function startStdio(config: Config): Promise<void> {
  // Redirect console.log to stderr so stdout is reserved for MCP protocol messages
  console.log = (...args: unknown[]) => console.error(...args);

  const { server, cleanup } = createMemoryServer(config);
  const transport = new StdioServerTransport();

  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  try {
    await server.connect(transport);
  } catch (err) {
    cleanup();
    throw err;
  }
}
