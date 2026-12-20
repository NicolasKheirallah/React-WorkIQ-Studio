# ADR 0008: No provider SDK yet

Date: 2026-12-20. Status: accepted.

## Context

The plan allows an extension SDK only once two adapters exist that would share it. Studio now has
several surfaces (MCP, A2A, Work IQ REST, Copilot Chat, Graph, Retrieval), but each has its own
request shape, approval rule and result view, and no third party has asked to add one.

## Decision

Do not build a provider SDK or a plugin loader. Add surfaces as ordinary modules.

## Consequences

No sandbox, versioning or plugin-signing work, and no new way to run code inside the app.
Revisit if two surfaces turn out to need the same interface, or a real extension is requested.
