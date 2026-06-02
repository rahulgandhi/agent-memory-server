# HTTP Client Setup

Connect an MCP client to a remote Agent Memory Server over Streamable HTTP.

## 1. Start the server

On the machine hosting the server:

```bash
# Set a strong random token
export AMS_TOKEN=$(openssl rand -hex 32)
echo "Token: $AMS_TOKEN"

# Start the server
ams serve
```

The server listens on `http://127.0.0.1:3100` by default. Use `--host 0.0.0.0` to accept connections from other machines (see the [operations guide](../docs/operations.md) for security considerations).

## 2. Configure your MCP client

Add the following to your MCP client's server configuration:

```json
{
  "mcpServers": {
    "memory": {
      "url": "http://your-server:3100/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN_HERE"
      }
    }
  }
}
```

Replace `your-server` with the hostname or IP of the machine running `ams serve`, and `YOUR_TOKEN_HERE` with the token value.

## 3. Verify the connection

Once connected, the MCP client should have access to three tools:

- **`remember`** — Store a new memory
- **`recall`** — Search for relevant memories
- **`forget`** — Remove a memory by ID

## Custom port and host

```bash
ams serve --host 0.0.0.0 --port 8080 --token my-secret
```

```json
{
  "mcpServers": {
    "memory": {
      "url": "http://your-server:8080/mcp",
      "headers": {
        "Authorization": "Bearer my-secret"
      }
    }
  }
}
```

## Team sharing

All clients that connect with the same token share the same database. Use team-scoped memories to share context:

```
remember("Deploy with --no-cache flag on staging", scope: "team", scopeKey: "platform-team")
```

Any other client connected to the same server can recall this memory by querying with `scope: "team"` and `scopeKey: "platform-team"`.
