---
title: "feat: Build agent memory server v1"
type: feat
status: active
date: 2026-06-01
origin: docs/brainstorms/2026-06-01-agent-memory-server-requirements.md
deepened: 2026-06-01
---

# feat: Build agent memory server v1

## Summary

Build `agent-memory-server` as a greenfield TypeScript/Node MCP server with local-first SQLite storage, semantic recall, confidence decay, conflict surfacing, local stdio mode, Streamable HTTP remote mode, bearer-token protection, and CLI inspection.

---

## Problem Frame

The requirements doc frames memory as missing agent infrastructure: developers are maintaining markdown notes for their agents, every new chat repeats repo discovery, hard-won debugging context disappears, and vendor-native memory does not travel across tools. V1 must prove that memory can be user-owned, portable, scoped, searchable, and maintainable without turning into a SaaS team-administration product.

The repo is currently greenfield. That means the plan must choose the initial package shape, storage boundary, transport boundary, test strategy, and operational surface instead of extending existing local patterns.

---

## Requirements

**Product and API Surface**

- R1. Provide MCP tools for `remember`, `recall`, and `forget`, preserving the explicit-memory posture from the origin document.
- R2. Support three memory scopes: personal, project, and team.
- R3. Return scope, timestamps, confidence, access history, and source metadata in recall results so consuming agents can judge usefulness.
- R4. Surface conflicting memories from different scopes instead of resolving them silently.
- R5. Keep conflict-resolution strategy outside the server core, while allowing client helpers to request simple resolution strategies.
- R6. Require explicit scope identity for project and team memories so recall can distinguish one repo/workspace or shared server context from another.

**Storage, Search, and Trust**

- R7. Use a local SQLite database as the source of truth for memories and metadata.
- R8. Provide semantic recall with local vector retrieval attached to SQLite rather than a separate vector database service.
- R9. Rank recall results with both semantic relevance and confidence.
- R10. Implement lightweight time-based confidence decay, refreshed by access or explicit confirmation.
- R11. Make stale, low-confidence, and forgotten memories inspectable through maintenance commands.

**Transport and Operation**

- R12. Support stdio transport for local MCP clients.
- R13. Support Streamable HTTP transport for remote/small-team MCP clients.
- R14. Protect remote transport with a single shared bearer token read from configuration.
- R15. Bind local remote-serving defaults conservatively and document how to expose the server intentionally.
- R16. Store data in a user-owned local file by default.

**Developer Experience and Verification**

- R17. Provide an installable CLI entry point for serving, local stdio use, and memory maintenance.
- R18. Include focused unit and integration coverage for storage, recall ranking, decay, conflict detection, transports, auth, and CLI behavior.
- R19. Document setup, data ownership, remote sharing, token configuration, and v1 scope boundaries.

---

## Key Technical Decisions

- **TypeScript/Node package:** Use TypeScript on Node as the v1 implementation stack. This matches the user's selected stack and aligns with the MCP TypeScript SDK ecosystem.
- **Current MCP remote transport:** Plan remote access around Streamable HTTP. The current MCP transport spec defines stdio and Streamable HTTP as the standard transports, while older HTTP+SSE is a backwards-compatibility path.
- **SQLite as authority:** Treat SQLite as the durable source of truth for all memory records, metadata, decay state, and maintenance history. Vector search is an attached retrieval layer, not a separate source of truth.
- **Explicit scope identity:** Store scope and scope key as first-class metadata. CLI defaults may infer a project key from the current workspace for convenience, but MCP tools should accept explicit scope identity so agents do not merge unrelated repos or teams.
- **Thin storage layer over SQL:** Use a small repository/service boundary over SQLite rather than a heavyweight ORM. V1 needs explicit migrations, vector-extension control, and easy portability more than abstraction.
- **Provider boundary for embeddings:** Define an embeddings provider interface with a local default provider and deterministic test provider. This keeps external model APIs out of the core product promise while allowing later provider swaps.
- **Server core is transport-agnostic:** Keep memory behavior in domain services that both stdio and Streamable HTTP transports call. Transport code should adapt MCP requests; it should not own memory policy.
- **Conflict evidence over conflict verdicts:** Implement conflict detection and result annotation in the service layer, but keep strategy choices such as project-first or personal-first at the client/helper boundary.
- **Bearer token only for v1 remote auth:** Implement one shared token for remote mode. Accounts, OAuth, JWT lifecycle, RBAC, and invite flows remain out of scope.
- **CLI is the maintenance UI:** Provide enough CLI inspection and mutation to keep the memory store healthy. Do not create a dashboard in v1.

---

## High-Level Technical Design

### Component Topology

```mermaid
flowchart TB
  Agent["MCP client / agent"] --> Local["stdio transport"]
  Agent --> Remote["Streamable HTTP transport"]
  Remote --> Auth["bearer token guard"]
  Local --> Tools["MCP tool handlers"]
  Auth --> Tools
  CLI["ams CLI"] --> Memory["memory service"]
  Tools --> Memory
  Memory --> Store["SQLite memory store"]
  Memory --> Search["retrieval service"]
  Search --> Embed["embedding provider"]
  Search --> Vector["SQLite vector index"]
  Store --> DB[("user-owned SQLite file")]
  Vector --> DB
```

The memory service owns remember/recall/forget behavior, confidence updates, conflict detection, and ranking. Transports and CLI are adapters over that service.

### Recall Flow

```mermaid
sequenceDiagram
  participant Agent as Agent
  participant MCP as MCP Tool Handler
  participant Memory as Memory Service
  participant Search as Retrieval Service
  participant Store as SQLite Store

  Agent->>MCP: recall query with scope filters
  MCP->>Memory: validate request
  Memory->>Search: embed query and retrieve candidates
  Search->>Store: read memory metadata and vectors
  Store-->>Search: candidate memories
  Search-->>Memory: relevance-ranked candidates
  Memory->>Memory: apply confidence decay and conflict annotation
  Memory->>Store: record access metadata
  Memory-->>MCP: recall result with evidence
  MCP-->>Agent: structured memory response
```

### Memory Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> Accessed: recalled
  Accessed --> Active: access metadata saved
  Active --> Decayed: time passes without access
  Decayed --> Active: confirmed or updated
  Decayed --> Accessed: recalled
  Active --> Forgotten: forget requested
  Decayed --> Forgotten: forget requested
  Forgotten --> [*]
```

Forgotten memory should stop appearing in ordinary recall while remaining auditable if the storage design keeps tombstones.

---

## Output Structure

The implementation is expected to create a small TypeScript package with separated domain, storage, transport, CLI, and test layers:

```text
.
├── README.md
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── src
│   ├── cli
│   ├── config
│   ├── domain
│   ├── embeddings
│   ├── mcp
│   ├── search
│   ├── storage
│   └── transports
├── migrations
├── docs
│   ├── configuration.md
│   ├── mcp-clients.md
│   └── operations.md
├── examples
└── tests
    ├── cli
    ├── integration
    ├── mcp
    ├── search
    ├── storage
    └── unit
```

The tree is a planning target, not a constraint. Implementation may adjust names if that produces a clearer package while preserving the same boundaries.

---

## Implementation Units

### U1. Package Scaffold and Runtime Baseline

- **Goal:** Create the TypeScript package foundation, CLI binary entry point, test harness, config loader, scope identity helpers, and public project documentation skeleton.
- **Requirements:** R6, R17, R18, R19
- **Dependencies:** None
- **Files:** `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md`, `src/index.ts`, `src/config/index.ts`, `src/config/scope.ts`, `src/cli/index.ts`, `tests/unit/config.test.ts`, `tests/unit/scope.test.ts`, `tests/cli/cli-help.test.ts`
- **Approach:** Establish an ESM TypeScript package with buildable source, testable CLI entry, central configuration parsing, and shared scope-key resolution. Include configuration fields for database path, remote bind host, remote port, shared token, default personal identity, and default project identity without implementing every consumer yet.
- **Patterns to Follow:** The current repo has no local patterns. Follow common Node package conventions and keep source boundaries explicit enough for later units to attach without reshuffling.
- **Test Scenarios:**
  - CLI help renders available top-level commands without initializing storage.
  - Config resolves defaults when no environment overrides are present.
  - Config accepts explicit database path, port, host, and token values.
  - Scope helper resolves explicit personal, project, and team identities without collapsing them into the same key.
  - Project scope can derive a stable convenience key from a workspace path when no explicit key is passed.
  - Invalid port or malformed config fails with a clear validation error.
- **Verification:** The package can typecheck and the baseline CLI/config tests pass.

### U2. SQLite Storage and Migration Layer

- **Goal:** Implement the durable local SQLite store for memories, metadata, scope, lifecycle state, and migration setup.
- **Requirements:** R2, R3, R6, R7, R10, R11, R16
- **Dependencies:** U1
- **Files:** `src/storage/database.ts`, `src/storage/migrations.ts`, `src/storage/memoryRepository.ts`, `src/domain/types.ts`, `migrations/0001_initial.sql`, `tests/storage/database.test.ts`, `tests/storage/memoryRepository.test.ts`
- **Approach:** Use a single user-owned SQLite file with explicit migrations. Model memories with scope, scope key, content, tags, timestamps, confidence metadata, access metadata, and forgotten/tombstone state. Keep repository methods narrow and domain-oriented: create, fetch, update, mark accessed, confirm, and forget.
- **Execution note:** Implement storage behavior test-first; mistakes here corrupt the trust substrate.
- **Patterns to Follow:** Use SQLite directly through a thin repository layer. Avoid hiding SQL behind a broad ORM abstraction until a later need appears.
- **Test Scenarios:**
  - A fresh database applies the initial migration exactly once.
  - Remembered personal, project, and team memories persist with distinct scopes.
  - Memories with the same scope but different scope keys do not appear in each other's recall candidate set.
  - Access metadata updates without changing original creation metadata.
  - Forget marks or removes a memory so ordinary reads no longer return it.
  - Reopening the same database file preserves stored memories and migration state.
  - Invalid scope or missing required content is rejected before persistence.
- **Verification:** Storage tests prove persistence, scope preservation, metadata updates, and forget behavior against a real temporary SQLite file.

### U3. Embedding and Retrieval Layer

- **Goal:** Provide semantic recall over the SQLite-backed memory store without introducing a separate vector database service.
- **Requirements:** R8, R9, R16
- **Dependencies:** U2
- **Files:** `src/embeddings/embeddingProvider.ts`, `src/embeddings/localEmbeddingProvider.ts`, `src/embeddings/testEmbeddingProvider.ts`, `src/search/retrievalService.ts`, `src/search/vectorIndex.ts`, `tests/search/retrievalService.test.ts`, `tests/search/vectorIndex.test.ts`, `tests/unit/embeddingProvider.test.ts`
- **Approach:** Define a provider interface for query and passage embeddings, plus a deterministic provider for tests. Store vectors alongside memory identifiers in SQLite through a vector-capable local index, including the embedding model identifier and vector dimension so provider changes can be detected. Retrieval should return candidate IDs with relevance scores, then join through the repository for authoritative metadata.
- **Technical design:** Directional retrieval contract:
  - Input: query text, scope filters, optional tag filters, result limit.
  - Output: memory candidates with relevance score and enough identifiers for the memory service to annotate confidence and conflicts.
  - Fallback: if vector initialization fails, fail clearly rather than silently pretending lexical search is semantic recall.
- **Patterns to Follow:** Keep embeddings and vector indexing behind interfaces so the core memory service does not depend on a specific model package.
- **Test Scenarios:**
  - Deterministic test embeddings return stable ranking for known memories.
  - Scope filters prevent out-of-scope memories from appearing in retrieval candidates.
  - Scope-key filters prevent memories from another repo or shared server context from entering candidates.
  - Tag filters narrow results without bypassing relevance ranking.
  - Missing vector index or embedding provider failure returns a controlled error.
  - Updating a memory refreshes its indexed representation.
- **Verification:** Search tests prove semantic-ranking plumbing with deterministic embeddings and validate that SQLite remains the authoritative metadata source.

### U4. Memory Service, Ranking, Decay, and Conflicts

- **Goal:** Implement the domain service for remember, recall, forget, confirm, update, confidence decay, ranking, and conflict annotation.
- **Requirements:** R1, R3, R4, R5, R6, R9, R10, R11
- **Dependencies:** U2, U3
- **Files:** `src/domain/memoryService.ts`, `src/domain/confidence.ts`, `src/domain/conflicts.ts`, `src/domain/ranking.ts`, `tests/unit/confidence.test.ts`, `tests/unit/conflicts.test.ts`, `tests/unit/ranking.test.ts`, `tests/integration/memoryService.test.ts`
- **Approach:** Keep domain behavior independent of MCP and CLI. Recall should combine retrieval relevance with current confidence, update access metadata, and annotate conflicts when multiple scoped memories answer the same query in incompatible ways. Conflict detection should be simple and explainable in v1, favoring explicit metadata and overlapping query relevance over hidden inference.
- **Execution note:** Add focused unit tests for confidence and conflict logic before wiring the service into transports.
- **Patterns to Follow:** Preserve the origin principle: memory is data, conflict resolution is policy.
- **Test Scenarios:**
  - Covers AE1. A newly connected agent can recall a stored project memory with scope and metadata.
  - Covers AE2. Personal and team memories that answer the same query are returned with a conflict annotation rather than a silent winner.
  - Covers AE3. An old unconfirmed memory ranks below a fresher or recently confirmed memory with similar relevance.
  - Covers AE5. Forgotten memories do not appear in ordinary recall.
  - Memories from a different project key are excluded even when their content is highly relevant.
  - Confirming a memory refreshes confidence without creating a duplicate memory.
  - Accessing a memory updates access count and last-accessed metadata.
  - Recall with `surface-all` returns all relevant conflict evidence.
  - Recall with project-first or personal-first client strategy narrows presentation without deleting the underlying conflict evidence.
  - Updating a memory's content persists the change and refreshes its retrieval index representation.
- **Verification:** Domain tests prove the core behavior without MCP transport dependencies.

### U5. MCP Tool Layer and Stdio Transport

- **Goal:** Expose the memory service through MCP tools and support local process-spawned usage through stdio.
- **Requirements:** R1, R2, R3, R6, R12, R17
- **Dependencies:** U4
- **Files:** `src/mcp/server.ts`, `src/mcp/tools.ts`, `src/mcp/schemas.ts`, `src/transports/stdio.ts`, `src/cli/stdio.ts`, `tests/mcp/tools.test.ts`, `tests/integration/stdioTransport.test.ts`
- **Approach:** Register `remember`, `recall`, and `forget` as MCP tools with explicit input validation and structured outputs. Keep tool handlers thin: validate, call the memory service, and map domain results into MCP responses. Ensure stdio logs do not pollute stdout, since MCP stdio requires stdout to contain only protocol messages.
- **Patterns to Follow:** Use the MCP TypeScript SDK server primitives and stdio transport examples from the official server guide.
- **Test Scenarios:**
  - `remember` tool stores personal, project, and team scoped memories through validated input.
  - `remember` rejects project or team memories without enough scope identity to avoid cross-context leakage.
  - `recall` tool returns structured results with scope, confidence, timestamps, and conflict metadata.
  - `forget` tool removes a memory from future ordinary recall.
  - Invalid tool input returns a validation error and does not mutate storage.
  - Stdio transport can initialize and serve tools without writing non-protocol output to stdout.
- **Verification:** MCP-level tests exercise tool contracts through the server boundary, not only direct service calls.

### U6. Streamable HTTP Remote Transport and Bearer Token Guard

- **Goal:** Support remote/small-team MCP access through Streamable HTTP with a single shared bearer token.
- **Requirements:** R2, R6, R13, R14, R15
- **Dependencies:** U5
- **Files:** `src/transports/http.ts`, `src/transports/auth.ts`, `src/cli/serve.ts`, `tests/integration/httpTransport.test.ts`, `tests/unit/auth.test.ts`
- **Approach:** Build a remote serve mode around Streamable HTTP as the primary remote MCP transport. Apply bearer-token validation before MCP request handling. Default local binding should be conservative, and intentional wider exposure should require explicit configuration.
- **Technical design:** Directional request gate:
  - If remote mode is enabled and no bearer token is configured, the server must refuse to start and emit a clear error directing the operator to set a token.
  - If remote mode is enabled and a token is configured, requests without the expected bearer token are rejected before reaching MCP handlers.
  - Auth rejection responses and log entries must never include the expected or submitted token value. Token values must be redacted in all log output.
  - If binding beyond localhost, startup should make that exposure visible in logs or CLI output.
  - Legacy HTTP+SSE compatibility remains deferred unless implementation discovers a must-support client.
- **Patterns to Follow:** Follow the MCP transport spec's security guidance: validate origins for HTTP connections, bind localhost by default for local serving, and authenticate remote connections.
- **Test Scenarios:**
  - Covers AE4. Two authorized clients can connect to the same remote server and recall team-scoped memories.
  - Missing bearer token is rejected before tool execution.
  - Incorrect bearer token is rejected before tool execution.
  - Authorized remote recall returns the same domain shape as stdio recall.
  - Remote clients sharing the same team scope key see the same team-scoped memories.
  - Remote clients using different team scope keys do not see each other's team-scoped memories.
  - Default bind host is localhost unless explicitly configured otherwise.
  - Origin validation rejects disallowed origins when configured.
- **Verification:** Integration tests prove remote MCP access, auth enforcement, and parity with stdio behavior.

### U7. CLI Inspection and Maintenance Commands

- **Goal:** Provide the maintenance UI for listing, searching, confirming, editing, and deleting memories from the local store.
- **Requirements:** R6, R11, R17, R19
- **Dependencies:** U4
- **Files:** `src/cli/remember.ts`, `src/cli/recall.ts`, `src/cli/forget.ts`, `src/cli/list.ts`, `src/cli/confirm.ts`, `src/cli/edit.ts`, `src/cli/format.ts`, `tests/cli/memoryCommands.test.ts`, `tests/cli/format.test.ts`
- **Approach:** Implement CLI commands as adapters over the same memory service used by MCP tools. Output should be inspectable by humans by default, with a structured output option for scripts. Maintenance commands should expose stale and low-confidence memories without requiring a dashboard.
- **Patterns to Follow:** Keep CLI formatting separate from domain behavior so tests can cover behavior without snapshotting incidental terminal styling.
- **Test Scenarios:**
  - CLI remember creates a memory in the requested scope.
  - CLI remember can use explicit project/team scope keys and prints the resolved scope key for inspection.
  - CLI recall prints relevant memories with scope and confidence metadata.
  - CLI list can filter by scope, tags, low confidence, and stale status.
  - CLI confirm refreshes confidence for a selected memory.
  - CLI forget prevents a selected memory from appearing in ordinary recall.
  - CLI edit updates content and refreshes the retrieval index.
  - Structured output mode is valid JSON and contains the same memory identifiers as human output.
- **Verification:** CLI tests prove the maintenance workflow can keep memory healthy without a web UI.

### U8. End-to-End Scenarios, Documentation, and Release Readiness

- **Goal:** Tie the package together with end-to-end tests, user-facing docs, example configuration, and v1 scope notes.
- **Requirements:** R18, R19
- **Dependencies:** U5, U6, U7
- **Files:** `README.md`, `docs/configuration.md`, `docs/mcp-clients.md`, `docs/operations.md`, `examples/mcp-stdio.json`, `examples/http-client.md`, `tests/integration/e2e-personal-project-team.test.ts`, `tests/integration/e2e-conflict-decay.test.ts`
- **Approach:** Document the two proof workflows: portable personal memory across agents and shared repo/team memory through a remote server. Include examples for local stdio configuration, remote server configuration, token setup, database path ownership, and maintenance routines. End-to-end tests should trace the origin acceptance examples across the full stack.
- **Patterns to Follow:** Documentation should reinforce v1 boundaries: no accounts, no dashboard, no passive learning, no graph, no external vector database.
- **Test Scenarios:**
  - Covers AE1. End-to-end local setup remembers repo context and recalls it through MCP.
  - Covers AE2. End-to-end conflict recall returns personal and team memories with conflict metadata.
  - Covers AE3. End-to-end stale memory ranking favors fresher or confirmed memory.
  - Covers AE4. End-to-end remote setup allows authorized clients to share team memory.
  - Covers AE5. End-to-end CLI forget removes bad memory from future MCP recall.
  - Documentation examples match the actual CLI and configuration names.
- **Verification:** End-to-end tests and docs together prove the package can be used by a new developer without hidden setup assumptions.

---

## Acceptance Examples

- AE1. **Portable repo memory:** Given a project memory exists in the local SQLite file, when a new stdio MCP client calls recall for repo context, then it receives the project memory with scope, confidence, and timestamps.
- AE2. **Conflict evidence:** Given personal and team memories both match a query but disagree, when recall runs with raw/surface-all behavior, then both memories are returned with a conflict marker.
- AE3. **Decay changes ranking:** Given two similarly relevant memories where one is stale and unconfirmed, when recall ranks candidates, then the stale memory is de-prioritized but remains inspectable.
- AE4. **Remote sharing:** Given the server runs in remote mode with a shared token, when two authorized clients connect, then both can recall team-scoped memories.
- AE5. **Maintenance cleanup:** Given a bad memory exists, when the maintainer forgets it through CLI, then subsequent MCP recall does not include it.
- AE6. **Scope identity enforcement:** Given a client calls `remember` with scope `project` but omits the scope key, when the server processes the request, then it rejects the call with a clear error indicating the required scope identity.
- AE7. **Decay refresh on confirmation:** Given a memory has decayed to low confidence, when a client accesses it via recall and then explicitly confirms it, then its confidence is restored and it ranks normally in subsequent recalls.

---

## Scope Boundaries

### Deferred for Later

- Passive or automatic learning from full agent sessions.
- Code-aware staleness detection based on repository changes.
- Graph relationships between memories, entities, projects, and people.
- Hosted SaaS operation, managed workspaces, billing, accounts, invites, OAuth, JWT lifecycle, and RBAC.
- Postgres, cloud database backends, or multi-node sync.
- Cross-server import/export beyond owning and copying the local data file.
- Legacy HTTP+SSE compatibility unless a must-support client forces it during implementation.

### Outside This Product's Identity for V1

- Vendor-specific memory that only works inside one IDE, model provider, or agent framework.
- A generic vector database without memory-specific scope, decay, conflict, and maintenance behavior.
- A decision engine that claims to know which memory is true when scopes disagree.
- An enterprise knowledge-management product with permissions, approval workflows, dashboards, and governance.

### Deferred to Follow-Up Work

- Package publishing automation, signed releases, and multi-platform binary bundling.
- Rich importers from existing markdown memory folders.
- Backwards-compatible transport adapters for older MCP clients.
- UI dashboards or browser-based memory review.

---

## System-Wide Impact

- **Data lifecycle:** Memory data becomes durable user-owned state. Migration, backup, and deletion behavior must be treated as product behavior, not incidental storage detail. The SQLite file should be created with restrictive file permissions (e.g., 0600) since it may contain sensitive agent context.
- **Security boundary:** Remote mode exposes a memory service over HTTP. Token enforcement, localhost defaults, origin validation, and clear exposure warnings are part of the v1 safety posture.
- **Scope boundary:** Scope keys prevent unrelated repos, workspaces, or shared teams from bleeding into each other. Any convenience inference must be visible and overrideable.
- **Trust posture:** Confidence and decay are ranking signals, not correctness guarantees. The UI/API language should avoid implying the system knows truth.
- **Protocol compatibility:** MCP transport choices affect which clients can connect. Streamable HTTP should be the primary remote target; legacy compatibility should be explicit follow-up work.
- **Dependency footprint:** Local embeddings and SQLite vector support may add native or model-download dependencies. The plan isolates those behind providers so later packaging work can improve portability.

---

## Risks and Dependencies

- **MCP SDK churn:** The TypeScript SDK and transport APIs have evolved. Pin a stable SDK generation during implementation and keep transport code isolated so upgrades are localized.
- **Vector extension packaging:** SQLite vector extension availability may differ by OS and architecture. The implementation should fail clearly if semantic search cannot initialize and should keep the vector adapter swappable.
- **Local embedding model size:** A local embedding provider may require model downloads or native runtime dependencies. Documentation should make first-run behavior explicit.
- **Bearer token simplicity:** A shared token is intentionally simple but coarse. The docs must tell teams needing stronger auth to put the server behind existing infrastructure until a later version exists.
- **Scope-key mistakes:** Bad defaults could leak memories across projects or make recall appear empty. The implementation should surface resolved scope identity in CLI output and logs where useful.
- **Synchronous SQLite access:** If the chosen SQLite driver is synchronous, long embedding or retrieval work should not block unrelated HTTP handling. Keep expensive embedding work isolated enough to move off-thread later if needed.

---

## Documentation and Operational Notes

- `README.md` should lead with the two proof workflows: portable personal memory and shared repo/team memory.
- `docs/configuration.md` should document database path, token, host, port, embedding provider, and local model/cache behavior.
- `docs/mcp-clients.md` should show local stdio and remote Streamable HTTP client configuration examples.
- `docs/operations.md` should document backup, restore by copying the SQLite file, stale-memory review, and safe remote exposure.
- The docs should use the current MCP term Streamable HTTP and explain that older HTTP+SSE compatibility is not part of v1 unless added later.

---

## Deferred / Open Questions

### From 2026-06-01 review

- **TLS/HTTPS for remote transport (P1, security-lens).** Bearer tokens sent over plain HTTP are transmitted in cleartext. The plan must decide whether remote mode serves over HTTPS directly (with configurable cert/key paths), requires deployment behind a TLS-terminating reverse proxy, or rejects startup without TLS unless an explicit `--allow-insecure` flag is passed.
- **Conflict detection mechanism needs operational definition (P1, adversarial).** The plan says to "annotate conflicts when multiple scoped memories answer the same query in incompatible ways" but never defines what makes two memories incompatible. Co-relevance (both match a query) is not the same as conflict. Define a testable v1 heuristic — e.g., same-topic + different scopes above a relevance threshold, or shared explicit tag with semantically dissimilar content.
- **Project scope-key derivation strategy (P1, adversarial).** The plan acknowledges scope-key mistakes as a risk but specifies no default derivation. Options include git remote origin URL (normalized), absolute path, directory name, or package name — each with different collision and portability tradeoffs. Specify the default and document how to override.
- **Retrieval service relationship to SQLite store (P2, coherence).** The component topology diagram routes Search only through Embed and Vector, but the recall flow sequence diagram shows Search calling Store directly. U3 approach says "join through the repository for authoritative metadata." Decide whether the retrieval service imports the repository or whether the memory service performs the join.
- **Passive recall vs active confirmation for confidence refresh (P2, adversarial).** R10 says decay is "refreshed by access or explicit confirmation" and recall updates access metadata — creating a feedback loop where any surfaced memory stays high-confidence. Consider distinguishing passive recall (returned in results, updates access count but not decay clock) from active confirmation (explicitly endorsed, resets confidence).
- **R5 client-side resolution helpers — v1 or deferred (P2, product-lens).** R5 specifies "allowing client helpers to request simple resolution strategies" but no implementation unit covers providing resolution strategies. Decide whether project-first/personal-first/surface-all helpers ship in v1 or are explicitly deferred.
- **Confidence model: continuous vs discrete (P2, adversarial).** The state diagram models confidence as a discrete state transition (Active → Decayed) while ranking treats it as a continuous signal. Choose one model and specify parameters — if continuous: decay function shape, initial value, decay rate/half-life, floor; if discrete: threshold and interaction with ranking scores.
- **Team scope-key establishment mechanism (P2, adversarial).** Personal scope is implicit and project scope can be inferred, but team scope requires multiple independent clients to agree on the same key with no discovery or coordination mechanism specified. Define how team keys are established — server-configured default, explicit key in connection config, or a list/discovery endpoint.

---

## Sources and Research

- Origin requirements: `docs/brainstorms/2026-06-01-agent-memory-server-requirements.md`
- MCP transport spec: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
- MCP TypeScript SDK server guide: https://ts.sdk.modelcontextprotocol.io/documents/server.html
- MCP TypeScript SDK repository: https://github.com/modelcontextprotocol/typescript-sdk
- SQLite vec1 docs: https://sqlite.org/vec1/doc/trunk/doc/vec1.md
- Drizzle SQLite docs, consulted as an alternative storage abstraction: https://orm.drizzle.team/docs/get-started-sqlite
- FastEmbed npm package, consulted for local TypeScript embedding feasibility: https://www.npmjs.com/package/fastembed
- Hugging Face Transformers.js v4 announcement, consulted as an alternate local embedding path: https://huggingface.co/blog/transformersjs-v4
