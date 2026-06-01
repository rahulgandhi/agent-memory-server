# Agent Memory Server

User-owned, portable memory for AI agents via the [Model Context Protocol](https://modelcontextprotocol.io/).

## What it does

Agent Memory Server (`ams`) gives your AI agents persistent, scoped memory that travels with you — not locked to any vendor, IDE, or model provider.

**Two core workflows:**

1. **Portable personal memory** — Store debugging context, preferences, and learned patterns locally. Any MCP-compatible agent can recall them across sessions.
2. **Shared repo/team memory** — Run a remote server with a shared token so teammates' agents share project context.

## Quick Start

```bash
# Install
npm install -g agent-memory-server

# Start in local stdio mode (for MCP clients like Claude Desktop)
ams stdio

# Or start a remote server for team sharing
AMS_TOKEN=your-shared-secret ams serve
```

## Features

- **Three scopes:** personal, project, and team memories with explicit scope keys
- **Semantic recall:** Find relevant memories by meaning, not just keywords
- **Confidence decay:** Old unconfirmed memories rank lower; confirmed memories stay fresh
- **Conflict surfacing:** When personal and team memories disagree, both are returned with conflict markers
- **CLI maintenance:** List, confirm, edit, and forget memories without a dashboard
- **Local-first:** SQLite database you own and control

## MCP Client Configuration

### Local stdio (Claude Desktop, etc.)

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

### Remote (Streamable HTTP)

```json
{
  "mcpServers": {
    "memory": {
      "url": "http://localhost:3100/mcp",
      "headers": {
        "Authorization": "Bearer your-shared-secret"
      }
    }
  }
}
```

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `AMS_DATABASE_PATH` | SQLite database file path | `~/.local/share/agent-memory-server/memories.db` |
| `AMS_HOST` | Remote server bind host | `127.0.0.1` |
| `AMS_PORT` | Remote server bind port | `3100` |
| `AMS_TOKEN` | Bearer token for remote auth | (none — required for remote mode) |
| `AMS_PERSONAL_ID` | Default personal identity | OS username |
| `AMS_PROJECT_ID` | Default project scope key | (none) |

## Data Ownership

Your memories live in a single SQLite file on your machine. Back up, copy, or delete it freely. No cloud sync, no accounts, no vendor lock-in.

## v1 Scope

This is a focused v1. It does **not** include: passive learning from sessions, code-aware staleness, memory graphs, accounts/OAuth/RBAC, hosted SaaS, dashboards, or Postgres backends.

## License

MIT
