import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MemoryService } from '../domain/memoryService.js';
import type { Config } from '../config/index.js';
import { resolveScope } from '../config/scope.js';
import { RememberInputSchema, RecallInputSchema, ForgetInputSchema } from './schemas.js';

/**
 * Register all memory tools on the given MCP server instance.
 */
export function registerTools(server: McpServer, service: MemoryService, config: Config): void {
  server.tool(
    'remember',
    'Store a new memory. Requires scope (personal/project/team). Project and team scopes require a scopeKey.',
    RememberInputSchema.shape,
    async (params) => {
      try {
        const resolved = resolveScope(params.scope, params.scopeKey, {
          personalIdentity: config.defaultPersonalIdentity,
          projectIdentity: config.defaultProjectIdentity,
        });

        const memory = await service.remember({
          content: params.content,
          scope: resolved.scope,
          scopeKey: resolved.scopeKey,
          tags: params.tags,
          source: params.source,
        });

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(memory) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: (err as Error).message }],
        };
      }
    },
  );

  server.tool(
    'recall',
    'Search for relevant memories by semantic query. Optionally filter by scope, scopeKey, and tags.',
    RecallInputSchema.shape,
    async (params) => {
      try {
        const results = await service.recall({
          query: params.query,
          scope: params.scope,
          scopeKey: params.scopeKey,
          tags: params.tags,
          limit: params.limit,
        });

        const response = results.map((r) => ({
          memory: r.memory,
          relevanceScore: r.relevanceScore,
          conflictMarker: r.conflictMarker ?? null,
        }));

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(response) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: (err as Error).message }],
        };
      }
    },
  );

  server.tool(
    'forget',
    'Remove a memory from future recall by its ID.',
    ForgetInputSchema.shape,
    async (params) => {
      try {
        await service.forget(params.id);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ forgotten: true, id: params.id }) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: (err as Error).message }],
        };
      }
    },
  );
}
