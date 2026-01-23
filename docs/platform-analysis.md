# OpenFlare Platform Analysis

This document summarizes research into the Cloudflare Workers platform, identifying what's open source, what needs to be implemented, and how to verify conformance.

## Architecture Overview

OpenFlare aims to provide a portable Cloudflare Workers runtime using:
- **workerd** (Apache 2.0) - The actual Workers runtime, open source
- **Iceberg persistence** - Portable state for Durable Objects on any S3-compatible storage
- **Cloudflare API-compatible server** - So standard wrangler works unchanged
- **Tunnel abstraction** - cloudflared, ngrok, tailscale for public access

## Platform Components

### Open Source (Use Directly)

| Component | Repository | What It Provides |
|-----------|------------|------------------|
| **workerd** | cloudflare/workerd | Core JS/Wasm runtime with V8 |
| **miniflare** | cloudflare/workers-sdk | Local dev simulator (uses workerd) |
| **wrangler** | cloudflare/workers-sdk | CLI and deployment tools |
| **workers-types** | cloudflare/workerd | TypeScript definitions |

### Simulated Locally, Proprietary Backend

| Service | Local Simulation | OpenFlare Strategy |
|---------|------------------|-------------------|
| **KV** | SQLite-based | Build on Durable Objects |
| **R2** | Filesystem-based | S3-compatible adapter |
| **D1** | SQLite file | SQLite with DO persistence |
| **Durable Objects** | Single-machine only | Iceberg state persistence |
| **Queues** | In-process | DO-based queue |
| **Cache API** | In-memory | Optional edge cache |

### Fully Proprietary (Need Implementation)

| Service | Priority | OpenFlare Approach |
|---------|----------|-------------------|
| **Global DO Distribution** | High | Single-region first, then multi |
| **Smart Placement** | Low | Manual placement initially |
| **Workers AI** | Medium | Adapter for external AI APIs |
| **Vectorize** | Low | Use existing vector DB solutions |
| **Hyperdrive** | Medium | PgBouncer or similar |
| **Browser Rendering** | Low | Playwright/Puppeteer container |

## Key TypeScript Interfaces

All interfaces are extracted from `@cloudflare/workers-types`. Key ones for OpenFlare:

### Core Worker
- `ExportedHandler` - fetch, scheduled, queue, email handlers
- `ExecutionContext` - waitUntil, passThroughOnException
- `Request`, `Response`, `Headers` - Web standard APIs

### Durable Objects (Priority)
- `DurableObject` - Base class with fetch, alarm, webSocket handlers
- `DurableObjectState` - Contains storage, id, props
- `DurableObjectStorage` - get, put, delete, list, transaction
- `SqlStorage` - exec(), databaseSize, Cursor
- `SyncKvStorage` - Synchronous get, put, delete, list

### Storage Bindings
- `KVNamespace` - get, put, delete, list with metadata
- `R2Bucket` - S3-like operations with multipart support
- `D1Database` - prepare, batch, exec, withSession
- `Queue` - send, sendBatch

### AI & Advanced
- `Ai` - run, gateway, autorag, models
- `Vectorize` / `VectorizeIndex` - query, insert, upsert, delete
- `Hyperdrive` - connect, connectionString

## Conformance Testing Strategy

### Current State of CF Testing

1. **workerd internal tests** - Being migrated to public repo, incomplete
2. **Vitest integration** - Official testing via `@cloudflare/vitest-pool-workers`
3. **WPT partial** - `pedantic_wpt` flag, limited to Event/EventTarget
4. **No public conformance suite** - Must build our own

### Recommended Approach

#### 1. Multi-Layer Test Suite Structure
```
@openflare/test/
├── web-platform/           # WPT-derived tests
│   ├── fetch/
│   ├── streams/
│   ├── url/
│   ├── crypto/
│   └── expectation.json
├── wintercg/               # WinterCG Minimum Common API
├── workers-api/            # CF-specific APIs
│   ├── kv/
│   ├── r2/
│   ├── durable-objects/
│   └── d1/
└── node-compat/           # Node.js API compatibility
```

#### 2. Test Runner Design (Deno Model)
- **expectation.json** - Track expected pass/fail per test
- **Auto-update mode** - Sync expectations with reality
- **Multi-target** - Run same tests against OpenFlare, miniflare, CF production

#### 3. Priority Test Categories

**High (Core Web APIs):**
- fetch, Request, Response, Headers
- URL, URLSearchParams
- ReadableStream, WritableStream, TransformStream
- crypto.subtle, crypto.getRandomValues

**Medium (Workers-Specific):**
- KV namespace operations
- R2 bucket operations
- Durable Object storage
- Environment bindings

**Lower (Extended):**
- WebSocket handling
- HTMLRewriter
- Cache API
- AI bindings

### Implementation Plan

1. **Phase 1: Core Runtime**
   - Use workerd directly for V8 execution
   - Implement DO storage with SQLite + Iceberg
   - Basic KV/R2 adapters

2. **Phase 2: Conformance Tests**
   - Extract relevant WPT tests
   - Build test harness (Deno wpt.ts model)
   - Create expectation tracking

3. **Phase 3: API Compatibility**
   - Build CF API-compatible server
   - Wrangler integration testing
   - Real-world app testing

## Package Structure

```
@openflare/do          ← Durable Objects runtime (priority)
@openflare/dev         ← CLI (openflare.dev)
@openflare/api         ← CF API-compatible server
@openflare/kv          ← KV (built on DO)
@openflare/r2          ← R2-compatible storage
@openflare/d1          ← D1-compatible SQLite
@openflare/queues      ← Queues (built on DO)
@openflare/workflows   ← Workflows (built on DO)
@openflare/test        ← Conformance test suite
```

## Key Decisions

1. **DO as primitive** - Everything builds on Durable Objects, just like CF does
2. **workerd for runtime** - Use the actual open-source runtime, not a simulation
3. **Iceberg for persistence** - Portable state format, works with any S3
4. **API proxy approach** - Point wrangler at our API server, not new CLI
5. **Conformance-first** - Tests that run on both CF and OpenFlare

## Resources

- [workerd repository](https://github.com/cloudflare/workerd)
- [workers-sdk repository](https://github.com/cloudflare/workers-sdk)
- [Web Platform Tests](https://github.com/web-platform-tests/wpt)
- [WinterTC Proposal](https://github.com/WinterTC55/proposal-minimum-common-api)
- [Deno WPT Runner](https://docx.deno.dev/contributing/web_platform_tests)
