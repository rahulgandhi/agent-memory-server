# Configuration Reference

Agent Memory Server is configured through environment variables. All settings have sensible defaults for local use.

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AMS_DATABASE_PATH` | Path to the SQLite database file | `~/.local/share/agent-memory-server/memories.db` (follows `XDG_DATA_HOME`) |
| `AMS_HOST` | Bind address for remote HTTP mode | `127.0.0.1` |
| `AMS_PORT` | Port for remote HTTP mode | `3100` |
| `AMS_TOKEN` | Bearer token for remote authentication | _(none — required for `ams serve`)_ |
| `AMS_PERSONAL_ID` | Default identity for personal-scope memories | OS username |
| `AMS_PROJECT_ID` | Default scope key for project-scope memories | _(none)_ |
| `AMS_EMBEDDING_PROVIDER` | Embedding provider to use | `local` |

## Database Path

The database file is created automatically on first use. The directory follows the XDG Base Directory spec:

```
$XDG_DATA_HOME/agent-memory-server/memories.db
```

If `XDG_DATA_HOME` is unset, it defaults to `~/.local/share/`.

Override with `AMS_DATABASE_PATH` to store the database anywhere:

```bash
AMS_DATABASE_PATH=/path/to/my/memories.db ams stdio
```

## Scope Identity

### Personal scope

Personal memories use `AMS_PERSONAL_ID` as the default scope key. If unset, the OS username is used. This means memories are tied to your user account by default.

### Project scope

Project memories require a scope key. You can set a default with `AMS_PROJECT_ID` or pass it explicitly per call. When using the MCP tools, provide `scopeKey` in the tool arguments.

### Team scope

Team memories always require an explicit scope key — there is no default. This ensures team identifiers are always intentional.

## Embedding Provider

The `local` embedding provider runs entirely in-process using a deterministic bag-of-words hashing approach. No model downloads or external APIs are required.

The provider boundary exists so a higher-quality model (transformers.js, ONNX, or a remote API) can be substituted later without changing the rest of the system.

## CLI Overrides

The `ams serve` command accepts `--host`, `--port`, and `--token` flags that override their corresponding environment variables:

```bash
ams serve --host 0.0.0.0 --port 8080 --token my-secret
```

## v1 Boundaries

The v1 configuration is intentionally minimal. The following are **not** supported:

- External vector databases (Postgres, Pinecone, etc.)
- Remote embedding APIs
- Multi-user accounts or OAuth/RBAC
- Configuration files (YAML, TOML, etc.) — environment variables only
