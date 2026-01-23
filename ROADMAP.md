# OpenFlare Roadmap

## Vision

OpenFlare provides a portable Cloudflare Workers platform using existing open-source components:
- **workerd** (Apache 2.0) - The actual Workers runtime
- **wrangler** - Standard CF CLI, unchanged
- **Iceberg** - Portable state persistence on any S3-compatible storage
- **Tunnel abstraction** - cloudflared, ngrok, tailscale for public access

**Key insight:** Instead of reimplementing the runtime, we build a CF API-compatible server that wrangler can target directly.

---

## Phase 0: Foundation (Current)

### Research & Planning
- [x] Catalog all CF Workers platform components (35+ services)
- [x] Identify open-source vs proprietary components
- [x] Extract TypeScript interfaces from @cloudflare/workers-types
- [x] Research existing test suites and conformance strategies
- [x] Document architecture in platform-analysis.md

### Documentation Site
- [x] Fumadocs-based static site
- [x] Architecture documentation
- [x] Platform deployment guides
- [ ] API reference
- [ ] Migration guides

### Project Setup
- [x] Repository structure with pnpm workspaces
- [x] Beads workflow integration
- [x] Package structure defined (@openflare/do, @openflare/dev)
- [ ] GitHub Actions CI/CD
- [ ] npm org setup (secured @openflare)

---

## Phase 1: Core API Server

### `@openflare/api` Package

The heart of OpenFlare - a Cloudflare API-compatible server that wrangler can target.

```bash
# Start OpenFlare API server
npx @openflare/api up

# Point wrangler at it
export CLOUDFLARE_API_BASE_URL=http://localhost:8787
wrangler deploy
```

#### Core Endpoints

| Endpoint | Purpose |
|----------|---------|
| `POST /client/v4/accounts/:id/workers/scripts` | Deploy Worker |
| `GET /client/v4/accounts/:id/workers/scripts` | List Workers |
| `DELETE /client/v4/accounts/:id/workers/scripts/:name` | Delete Worker |
| `PUT /client/v4/accounts/:id/workers/scripts/:name/bindings` | Update bindings |
| `GET /client/v4/accounts/:id/workers/durable_objects/namespaces` | List DO namespaces |

#### Milestones

- [ ] Scaffold API server (Hono or similar)
- [ ] Implement Worker deployment endpoints
- [ ] Implement DO namespace management
- [ ] workerd integration for execution
- [ ] Basic authentication layer

---

## Phase 2: Durable Objects Runtime

### `@openflare/do` Package

Portable DO runtime that matches CF's DurableObject interface exactly.

#### Components

1. **StatelessDOState**
   - Implements `DurableObjectState` interface
   - Uses sql.js for in-memory SQLite
   - Supports storage.sql() API
   - Status: Design complete, extraction from dotdo needed

2. **IcebergStateAdapter**
   - Persists SQLite state to Iceberg V2 snapshots
   - Works with R2, S3, MinIO, or any S3-compatible storage
   - Handles manifest files, data files
   - Status: Design complete, extraction needed

3. **FencingTokenManager**
   - Distributed locks to prevent split-brain
   - Ensures single-writer semantics
   - Status: Design complete, extraction needed

#### Milestones

- [ ] Extract StatelessDOState from dotdo
- [ ] Extract IcebergStateAdapter
- [ ] Extract FencingTokenManager
- [ ] Match DurableObjectStorage interface exactly
- [ ] Comprehensive test suite

---

## Phase 3: Conformance Testing

### `@openflare/test` Package

Tests that run against both CF and OpenFlare to verify compatibility.

#### Test Suite Structure

```
@openflare/test/
├── web-platform/           # WPT-derived tests
│   ├── fetch/
│   ├── streams/
│   ├── url/
│   └── crypto/
├── wintercg/               # WinterCG Minimum Common API
├── workers-api/            # CF-specific APIs
│   ├── kv/
│   ├── r2/
│   ├── durable-objects/
│   └── d1/
└── node-compat/           # Node.js API compatibility
```

#### Test Runner (Deno Model)

- **expectation.json** - Track expected pass/fail per test
- **Auto-update mode** - Sync expectations with reality
- **Multi-target** - Run same tests against OpenFlare, miniflare, CF production

```bash
# Run conformance tests
OPENFLARE_TEST_TARGET=cloudflare pnpm test:conformance
OPENFLARE_TEST_TARGET=openflare pnpm test:conformance
```

#### Milestones

- [ ] Extract relevant WPT tests for fetch, streams, URL, crypto
- [ ] Build test harness with expectation tracking
- [ ] Create DO storage conformance tests
- [ ] Add KV/R2/D1 API tests
- [ ] CI integration for dual-target testing

---

## Phase 4: Tunnel Abstraction

### `@openflare/tunnel` Package

Public access to your local/private OpenFlare instance.

#### Supported Tunnels

| Tunnel | Cost | Notes |
|--------|------|-------|
| cloudflared | Free | Recommended, native CF integration |
| ngrok | Freemium | Easy setup, limited free tier |
| tailscale | Free for personal | Private network approach |

```bash
# Start with cloudflared tunnel
npx @openflare/api up --tunnel=cloudflared

# Or ngrok
npx @openflare/api up --tunnel=ngrok
```

#### Milestones

- [ ] cloudflared integration
- [ ] ngrok integration
- [ ] tailscale integration
- [ ] Auto-configure tunnel on startup
- [ ] Persistent tunnel URLs option

---

## Phase 5: Storage Services

Built on DO as the primitive, exactly like CF does.

### `@openflare/kv` - Workers KV

```typescript
// Uses DO storage underneath
const kv = createKV(doStub);
await kv.put('key', 'value');
```

### `@openflare/r2` - R2-Compatible Storage

```typescript
// Adapts S3-compatible storage
const r2 = createR2Adapter({
  endpoint: 'https://s3.amazonaws.com',
  bucket: 'my-bucket'
});
```

### `@openflare/d1` - D1-Compatible SQLite

```typescript
// Uses DO storage.sql() API
const d1 = createD1(doStub);
const result = d1.prepare('SELECT * FROM users').all();
```

### `@openflare/queues` - Message Queues

```typescript
// DO-based queue implementation
const queue = createQueue(doStub);
await queue.send({ type: 'job', data: {} });
```

### `@openflare/workflows` - Durable Workflows

```typescript
// DO-based workflow engine
const workflow = createWorkflow(doStub);
await workflow.run(myWorkflowDefinition);
```

#### Milestones

- [ ] KV API implementation
- [ ] R2 adapter with multipart support
- [ ] D1 with full SQL API
- [ ] Queues with batch operations
- [ ] Workflows with step functions

---

## Phase 6: Developer Experience

### `@openflare/dev` CLI

Supplement to wrangler for OpenFlare-specific operations.

```bash
openflare login              # OAuth authentication
openflare deploy -p docker   # Deploy to Docker
openflare deploy -p k8s      # Deploy to Kubernetes
openflare deploy -p fly      # Deploy to fly.io
openflare snapshot list      # List Iceberg snapshots
openflare snapshot restore   # Restore from snapshot
```

### Local Development

- Works with `wrangler dev` out of the box
- Iceberg snapshots for state portability
- Debug tooling integration

### Observability

- Metrics export (Prometheus format)
- Distributed tracing
- Log aggregation patterns
- Grafana dashboard templates

---

## Phase 7: Platform Deployment

Deployment configurations for various platforms.

### Docker
- Base image with workerd
- Health check endpoints
- Graceful shutdown
- Status: Template exists in deploy/docker/

### Kubernetes
- Helm chart with HPA, PDB
- StatefulSet for Iceberg persistence
- Service mesh integration
- Status: Chart exists in deploy/k8s/

### fly.io
- Multi-region deployment
- Volume persistence
- Auto-stop/start
- Status: Config exists in deploy/fly/

### Future Platforms
- [ ] AWS Lambda/ECS
- [ ] Azure Container Apps
- [ ] GCP Cloud Run
- [ ] Render
- [ ] Railway

---

## Success Criteria

| Phase | Criteria |
|-------|----------|
| 0 | Research complete, architecture documented |
| 1 | `wrangler deploy` works against OpenFlare API |
| 2 | Counter DO runs with Iceberg persistence |
| 3 | Conformance tests pass on both CF and OpenFlare |
| 4 | Public access via cloudflared tunnel |
| 5 | KV, R2, D1 APIs working on DO primitive |
| 6 | Developer workflow comparable to wrangler |
| 7 | Production deployment on K8s with monitoring |

---

## Non-Goals

1. **Fork workerd** - We use it directly, no modifications
2. **Replace Cloudflare** - CF is still best for global edge
3. **100% feature parity day one** - Prioritize based on usage
4. **Proprietary service parity** - Workers AI, Hyperdrive etc. are adapter patterns

---

## Open Source Components We Use

| Component | Repository | License |
|-----------|------------|---------|
| workerd | cloudflare/workerd | Apache 2.0 |
| miniflare | cloudflare/workers-sdk | MIT |
| wrangler | cloudflare/workers-sdk | Apache 2.0 |
| workers-types | cloudflare/workerd | Apache 2.0 |

---

## Contributing

Priority areas for contribution:
1. Conformance tests (especially DO storage)
2. API server endpoints
3. Platform deployment configs
4. Documentation improvements

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.
