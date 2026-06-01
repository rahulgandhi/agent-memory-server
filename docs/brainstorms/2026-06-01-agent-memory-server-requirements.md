---
date: 2026-06-01
topic: agent-memory-server
---

# Agent Memory Server Requirements

## Summary

`agent-memory-server` v1 is a user-owned portable memory vault for AI agents, with shared repo memory as the first proof workflow. Agents connect through MCP to remember, recall, and forget scoped memories, so useful context survives tool switches, new chats, and small-team project work.

---

## Problem Frame

Developers are becoming the memory layer for their agents. The clearest signal is manual workaround behavior: project-level markdown files, repeated "read this first" instructions, and hand-maintained notes whose job is to make an AI agent remember what prior sessions already learned.

The cost shows up in several ways. Every fresh chat repeats project discovery. Agents rediscover stack choices, deployment conventions, and configuration details session after session. Hard-won debugging context disappears when a conversation ends, even when the same bug resurfaces in a nearby form. Tool switching makes the loss sharper: memory trapped inside one vendor does not move to the next.

Existing adjacent tools do not satisfy this shape. Framework memory tends to be coupled to a specific agent stack. Vector databases provide retrieval primitives but not a memory product with scopes, conflict behavior, decay, and explicit ownership. Native vendor memory may improve, but that does not remove the need for memory that users own and can carry across agents.

---

## Key Decisions

- **Portable vault is the product thesis.** Ownership and portability are the durable wedge: the user should control the memory data, and that memory should remain useful across agents and vendors.
- **Repo memory is the first proof workflow.** Shared project context makes the value concrete quickly: a repo can carry durable working knowledge that multiple connected agents can recall.
- **Memory is data; conflict resolution is policy.** The server returns relevant memories with scope, confidence, freshness, and conflict signals. Clients and consuming agents decide which policy to apply.
- **Explicit memory first.** V1 should only store memories that are deliberately written through the memory API or CLI. Passive session extraction is deferred until the trusted memory substrate works.
- **Small-team sharing without team administration.** Team scope in v1 means shared server memory over a protected connection, not accounts, invites, roles, or an admin product.
- **Confidence is a freshness signal, not truth.** Lightweight decay and access metadata help rank recall results, but the system should not imply that it can know whether a memory is correct.

---

## Actors

- A1. **Solo developer switching agents.** Wants personal and project memory to follow them across tools such as Codex, Claude Code, Cursor, Copilot, or custom MCP clients.
- A2. **Small team sharing repo context.** Wants agents used by multiple teammates to recall shared project knowledge without requiring a SaaS workspace.
- A3. **Consuming agent or agent client.** Calls memory tools and applies its own conflict-resolution policy based on task context.
- A4. **Project maintainer.** Runs, configures, inspects, and backs up the memory server.

---

## Requirements

**Core Memory Behavior**

- R1. The server must expose MCP tools for remembering, recalling, and forgetting memories.
- R2. A memory must preserve enough descriptive metadata for agents to judge usefulness, including scope, tags, timestamps, confidence, access history, and update history.
- R3. Recall must support semantic search so an agent can ask natural questions such as "how do we deploy this repo?" and receive relevant memories.
- R4. Recall must rank results using both relevance and confidence by default, so stale or rarely confirmed memory naturally loses weight.
- R5. Forget must support removing memories that are wrong, obsolete, sensitive, or no longer useful.

**Scopes**

- R6. V1 must support three scopes: personal memory that follows a user, project memory tied to a repo or workspace, and team memory shared through a server.
- R7. Scope must be visible in recall results so consuming agents can distinguish personal preference from project or team knowledge.
- R8. Project memory must support the "stop rediscovering this repo" workflow: stack choices, deploy commands, conventions, recurring gotchas, and debugging context.
- R9. Team memory must be visible to all authorized clients connected to the shared server.
- R10. V1 must not present team scope as full organization management; it is shared memory behind a server URL and access token.

**Conflict Handling**

- R11. When recall finds competing memories from different scopes that answer the same query, the server must surface the conflict rather than silently choosing a winner.
- R12. Conflict responses must include all relevant memories with annotations that allow the consuming agent to reason about scope, recency, confidence, and source.
- R13. The raw API behavior should default to surfacing all relevant conflict evidence.
- R14. Client helpers may offer simple resolution strategies such as project-first, personal-first, and surface-all, but those strategies must remain client policy rather than server truth.

**Decay and Trust Signals**

- R15. Each memory must start with high confidence and decay over time unless accessed or explicitly confirmed.
- R16. Access and confirmation should refresh confidence in a lightweight, understandable way.
- R17. Time-based decay is sufficient for v1; code-aware staleness detection is deferred.
- R18. Recall results must make trust signals visible enough that agents can avoid treating old memories as unquestioned facts.

**Transport and Operation**

- R19. The server must support local use for a single developer and remote use for small-team sharing.
- R20. Local use should be simple enough to wire into an MCP client configuration without a separate hosted service.
- R21. Remote use must allow multiple agents to connect to the same memory server.
- R22. Remote access in v1 must be protected by a single shared bearer token, not accounts or role-based permissions.
- R23. V1 must store memory in a local, user-owned data file by default so the owner can back it up, inspect it, move it, or delete it.

**Inspection and Maintenance**

- R24. V1 must include a CLI inspection path for listing, searching, confirming, editing, and deleting memories.
- R25. The CLI must make stale or low-confidence memories discoverable so maintainers can clean up bad context before it hurts an agent.
- R26. V1 should not require a web dashboard to perform ordinary memory maintenance.

---

## Key Flows

- F1. Solo developer carries memory across agents.
  - **Trigger:** A developer starts using a different coding agent on an existing repo.
  - **Actors:** A1, A3
  - **Steps:** The agent connects to the memory server, recalls project and personal memories, and uses returned metadata to avoid rediscovering known conventions.
  - **Outcome:** The new agent starts with useful context without the developer re-explaining the repo.
  - **Covers:** R1, R3, R6, R7, R8, R23

- F2. Debugging context survives a session boundary.
  - **Trigger:** A tricky issue reappears after a prior session produced a useful mental model.
  - **Actors:** A1, A3
  - **Steps:** The agent recalls prior debugging notes, sees confidence and timestamps, and incorporates still-relevant context into the new investigation.
  - **Outcome:** The user does not have to reconstruct the full reasoning path from scratch.
  - **Covers:** R2, R3, R4, R15, R18

- F3. Small team shares repo memory.
  - **Trigger:** Multiple teammates or agents work against the same project.
  - **Actors:** A2, A3, A4
  - **Steps:** A maintainer runs a shared memory server, clients connect with the shared token, and team-scoped memories become visible to connected agents.
  - **Outcome:** Project knowledge is shared without creating a full team administration product.
  - **Covers:** R9, R10, R19, R21, R22

- F4. Agent encounters conflicting memories.
  - **Trigger:** Recall returns personal and project or team memories that disagree.
  - **Actors:** A1, A2, A3
  - **Steps:** The server returns both memories with conflict annotations and trust metadata; the consuming agent applies its chosen policy or surfaces the conflict to the user.
  - **Outcome:** Wrong precedence is not baked into the memory layer.
  - **Covers:** R11, R12, R13, R14

- F5. Maintainer cleans stale memory.
  - **Trigger:** A memory becomes outdated or causes bad agent behavior.
  - **Actors:** A4
  - **Steps:** The maintainer uses the CLI to find the memory, inspect its metadata, and confirm, edit, or forget it.
  - **Outcome:** The memory store improves over time instead of becoming a pile of stale instructions.
  - **Covers:** R5, R15, R16, R24, R25

---

## Acceptance Examples

- AE1. **New agent, same repo.**
  - **Covers:** R3, R6, R8, R23
  - **Given:** A project memory records the repo's stack and deployment convention.
  - **When:** A newly configured agent asks what it should know before making a change.
  - **Then:** Recall returns the relevant project memory with scope and metadata, without requiring the user to paste a manual note.

- AE2. **Personal and team memories disagree.**
  - **Covers:** R11, R12, R13, R14
  - **Given:** A personal memory says to use an older local workflow and a team memory says the project now uses a different workflow.
  - **When:** An agent recalls the workflow.
  - **Then:** The server marks the result as conflicting and returns both memories with scope, confidence, and recency signals.

- AE3. **Stale memory loses influence.**
  - **Covers:** R4, R15, R16, R18
  - **Given:** A memory has not been accessed or confirmed for a long time.
  - **When:** Recall finds it alongside a fresher memory with similar relevance.
  - **Then:** Ranking favors the fresher or confirmed memory while still allowing the old memory to be inspected.

- AE4. **Team sharing without accounts.**
  - **Covers:** R9, R10, R21, R22
  - **Given:** A small team runs a shared server protected by one token.
  - **When:** Two approved clients connect to the server.
  - **Then:** Both can recall team-scoped memories, and there is no account, invite, or role-management flow in v1.

- AE5. **Bad memory removal.**
  - **Covers:** R5, R24, R25
  - **Given:** A memory causes an agent to suggest an obsolete command.
  - **When:** The maintainer finds it through the CLI and forgets it.
  - **Then:** Future recalls no longer return that memory.

---

## Success Criteria

- A solo developer can switch agents and preserve useful repo and personal context without copying markdown notes by hand.
- A small team can run a shared memory server and have multiple agents recall team-scoped project knowledge.
- Recall responses give agents enough metadata to avoid treating stale or conflicting memory as unquestioned truth.
- The v1 product can be explained as user-owned, portable memory infrastructure rather than another framework-specific memory feature.
- The system remains maintainable as an OSS v1: local-first storage, simple transport choices, explicit remember operations, and CLI maintenance.

---

## Scope Boundaries

### Deferred for Later

- Passive or automatic learning from entire agent sessions.
- Code-aware staleness detection that marks memories stale when files or APIs change.
- Graph relationships between memories, entities, projects, and people.
- Hosted SaaS operation, managed workspaces, billing, and team administration.
- Postgres or cloud database backends.
- Cross-server import, export, or sync beyond direct ownership of the local data file.

### Outside This Product's Identity for V1

- Vendor-specific memory that only works inside one IDE, model provider, or agent framework.
- A generic vector database without memory-specific scope, decay, conflict, and maintenance behavior.
- A decision engine that claims to know which memory is true when scopes disagree.
- A full enterprise knowledge-management product with permissions, approval workflows, and dashboards.

---

## Dependencies and Assumptions

- MCP remains the right protocol surface for connecting multiple agents and tools to a shared memory service.
- Early users are comfortable with developer-native setup and CLI inspection if the core memory value is clear.
- A local-first data file is enough for v1 ownership, backup, and portability needs.
- Small teams that need stronger access control can place the server behind existing infrastructure until a later product tier exists.
- The first version should optimize trust and correctness over magic; users will accept explicit remember operations if recall is useful and portable.
