# Operations Guide

## Backup and Restore

All data lives in a single SQLite file. Back it up by copying the file:

```bash
# Default location
cp ~/.local/share/agent-memory-server/memories.db ~/backups/memories-$(date +%F).db

# Or wherever AMS_DATABASE_PATH points
cp "$AMS_DATABASE_PATH" ~/backups/memories-$(date +%F).db
```

To restore, copy the backup file back:

```bash
cp ~/backups/memories-2026-06-01.db ~/.local/share/agent-memory-server/memories.db
```

No special import/export commands are needed — it's just a file.

## Reviewing Stale Memories

Over time, unconfirmed memories lose confidence through exponential decay (half-life ~14 days). Review and prune them periodically:

```bash
# List stale memories (low confidence, unconfirmed)
ams list --stale

# Confirm a memory you still find useful (resets confidence to 1.0)
ams confirm <id>

# Forget a memory that's no longer relevant
ams forget <id>
```

### Recommended maintenance cadence

- **Weekly:** Run `ams list --stale` to review decayed memories. Confirm the ones that are still useful.
- **Monthly:** Review all memories in a scope with `ams list --scope personal` and prune anything outdated.

## Editing Memories

Update a memory's content without creating a new one:

```bash
ams edit <id> "Updated content goes here"
```

The memory's embedding is re-indexed automatically.

## CLI Commands Reference

| Command | Description |
|---------|-------------|
| `ams stdio` | Start MCP server in local stdio mode |
| `ams serve` | Start MCP server in remote HTTP mode |
| `ams remember <content>` | Store a new memory |
| `ams recall <query>` | Search for relevant memories |
| `ams forget <id>` | Remove a memory from future recall |
| `ams list` | List stored memories |
| `ams confirm <id>` | Confirm a memory (reset confidence) |
| `ams edit <id> <content>` | Edit a memory's content |

## Remote Exposure

### Localhost only (default)

By default, `ams serve` binds to `127.0.0.1`. Only local connections are accepted.

### LAN / external access

To expose the server beyond localhost:

```bash
AMS_TOKEN=strong-random-token ams serve --host 0.0.0.0
```

**Security considerations:**

- Always set a strong, random bearer token (`AMS_TOKEN`)
- Use a reverse proxy (nginx, caddy) with TLS for production exposure
- The server does not support TLS directly — terminate TLS at the proxy
- The server uses a single shared token, not per-user auth. All clients with the token have full access.

### Example nginx reverse proxy

```nginx
server {
    listen 443 ssl;
    server_name memory.example.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location /mcp {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

## Database Migrations

Migrations run automatically when the server starts. The migration state is tracked in a `schema_version` table inside the database. No manual migration steps are required.

## Troubleshooting

### "Remote mode requires a bearer token"

Set `AMS_TOKEN` before running `ams serve`:

```bash
AMS_TOKEN=my-secret ams serve
```

### "Project scope requires a scope key"

Either set `AMS_PROJECT_ID` or pass `scopeKey` explicitly when calling `remember` with `scope: "project"`.

### Memories not found by recall

The local embedding provider uses simple bag-of-words matching. Recall works best with queries that share vocabulary with the stored memory. Exact synonyms or rephrased content may not match well.

## v1 Boundaries

The following are **not** included in v1:

- Passive learning from agent sessions
- Code-aware staleness detection
- Memory graphs or relationship tracking
- Accounts, OAuth, or RBAC
- Hosted SaaS or dashboard UI
- Postgres or external vector database backends
