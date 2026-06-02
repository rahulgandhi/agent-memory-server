# MCP Client Setup

Agent Memory Server exposes three MCP tools — `remember`, `recall`, and `forget` — over two transports.

## Local stdio (Claude Desktop, VS Code, etc.)

For a single-user setup on your own machine, use the stdio transport. The MCP client spawns `ams stdio` as a subprocess.

### Claude Desktop

Add to your Claude Desktop MCP configuration (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "memory": {
      "command": "ams",
      "args": ["stdio"]
    }
  }
}
```

### Generic MCP client

Any MCP client that supports stdio can use the same pattern. See [`examples/mcp-stdio.json`](../examples/mcp-stdio.json) for a standalone config file.

### Custom database path

To use a non-default database location:

```json
{
  "mcpServers": {
    "memory": {
      "command": "ams",
      "args": ["stdio"],
      "env": {
        "AMS_DATABASE_PATH": "/path/to/my/memories.db"
      }
    }
  }
}
```

### Project scope default

To auto-scope project memories without passing `scopeKey` every time:

```json
{
  "mcpServers": {
    "memory": {
      "command": "ams",
      "args": ["stdio"],
      "env": {
        "AMS_PROJECT_ID": "my-project"
      }
    }
  }
}
```

## Remote Streamable HTTP (shared / team use)

For multi-agent or multi-user setups, run `ams serve` on a shared machine and connect MCP clients over HTTP with a bearer token.

### Start the server

```bash
AMS_TOKEN=your-shared-secret ams serve
```

### Connect an MCP client

Configure your MCP client to point at the server's `/mcp` endpoint:

```json
{
  "mcpServers": {
    "memory": {
      "url": "http://your-server:3100/mcp",
      "headers": {
        "Authorization": "Bearer your-shared-secret"
      }
    }
  }
}
```

See [`examples/http-client.md`](../examples/http-client.md) for detailed setup steps.

### Authentication

Remote mode requires `AMS_TOKEN` (or `--token`). All requests must include the token as a `Bearer` header. The token is compared using constant-time equality to prevent timing attacks.

## Available MCP Tools

### `remember`

Store a new memory.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `content` | string | yes | The memory text |
| `scope` | `personal` \| `project` \| `team` | yes | Memory scope |
| `scopeKey` | string | no | Scope identifier (required for project/team unless defaults are set) |
| `tags` | string[] | no | Categorization tags |
| `source` | string | no | Where the memory came from |

### `recall`

Search for relevant memories by semantic query.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `query` | string | yes | Natural language search query |
| `scope` | string | no | Filter by scope |
| `scopeKey` | string | no | Filter by scope key |
| `tags` | string[] | no | Filter by tags |
| `limit` | number | no | Max results (default 10, max 100) |

### `forget`

Remove a memory from future recall by its ID.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | string | yes | Memory ID to forget |
