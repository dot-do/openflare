# OpenFlare Vision

## What is OpenFlare?

OpenFlare is an open-source, API-compatible implementation of the Cloudflare Workers platform that runs on any infrastructure.

**The core promise:** Use `wrangler deploy` to deploy your Workers anywhere—not just Cloudflare.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Your Infrastructure                       │
│         (Docker, K8s, VM, bare metal, edge, etc.)           │
│                                                              │
│  ┌────────────────┐     ┌────────────────┐                  │
│  │    workerd     │     │    Iceberg     │                  │
│  │   (Workers +   │────▶│   State on     │                  │
│  │      DOs)      │     │  S3/R2/MinIO   │                  │
│  └────────────────┘     └────────────────┘                  │
│          │                                                   │
│          ▼                                                   │
│  ┌────────────────┐                                         │
│  │ @openflare/api │  ← Cloudflare API-compatible server     │
│  └────────────────┘                                         │
│          │                                                   │
└──────────┼───────────────────────────────────────────────────┘
           │
           ▼
┌─────────────────────────────────────────────────────────────┐
│                   Tunnel Abstraction                         │
│                                                              │
│   cloudflared (free)  │  ngrok  │  tailscale  │  ...        │
└─────────────────────────────────────────────────────────────┘
           │
           ▼
      Public Internet
           │
           ▼
┌─────────────────────────────────────────────────────────────┐
│                        wrangler                              │
│                  (unchanged, just works)                     │
│                                                              │
│   CLOUDFLARE_API_BASE_URL=https://your-openflare-instance   │
└─────────────────────────────────────────────────────────────┘
```

## Strategy: Standing on Giants

### What's Already Open Source

| Project | License | What it provides |
|---------|---------|------------------|
| **workerd** | Apache 2.0 | The actual Workers runtime |
| **miniflare** | MIT | Local simulator with DO support |
| **workers-types** | Apache 2.0 | TypeScript definitions |
| **wrangler** | Apache 2.0 | CLI and deployment tools |

### What OpenFlare Adds

1. **Cloudflare API-compatible server** - So wrangler talks to us
2. **Iceberg state persistence** - Portable DO state
3. **Tunnel abstraction** - cloudflared, ngrok, tailscale
4. **Multi-platform orchestration** - Docker, K8s, fly.io configs

### What We Reverse-Engineer

For proprietary services, we implement from TypeScript interfaces:
- Exact same API signatures
- Conformance tests that run on both CF and OpenFlare
- Identical behavior verification

## Package Ecosystem

```
@openflare/api         ← Cloudflare API-compatible server (core)
@openflare/do          ← Durable Objects + Iceberg persistence
@openflare/tunnel      ← cloudflared/ngrok/tailscale abstraction
@openflare/kv          ← Workers KV (built on DO)
@openflare/r2          ← R2-compatible storage interface
@openflare/d1          ← D1-compatible SQLite (built on DO)
@openflare/queues      ← Queues (built on DO)
@openflare/workflows   ← Workflows (built on DO)
@openflare/ai          ← AI inference adapters
@openflare/test        ← Conformance test suite
```

## Conformance Testing Strategy

Every OpenFlare package includes tests that:

1. **Run against real Cloudflare** - Verify expected behavior
2. **Run against OpenFlare** - Verify our implementation matches
3. **Diff the results** - Catch any behavioral differences

```bash
# Run conformance tests
OPENFLARE_TEST_TARGET=cloudflare pnpm test:conformance
OPENFLARE_TEST_TARGET=openflare pnpm test:conformance
```

## Usage

### Quick Start

```bash
# Start OpenFlare locally
npx @openflare/api up

# Deploy with standard wrangler (just point to OpenFlare)
export CLOUDFLARE_API_BASE_URL=http://localhost:8787
wrangler deploy
```

### Production (with tunnel)

```bash
# Start with cloudflared tunnel (free)
npx @openflare/api up --tunnel=cloudflared

# Or ngrok
npx @openflare/api up --tunnel=ngrok

# Wrangler just works
wrangler deploy
```

### Self-Hosted (Docker/K8s)

```bash
# Docker
docker run -d ghcr.io/openflare/openflare

# Kubernetes
helm install openflare openflare/openflare
```

## Why OpenFlare?

### For Developers
- **Same tools**: Keep using wrangler, same workflow
- **Local-first**: Run full Workers platform locally
- **No lock-in**: Your code runs anywhere

### For Enterprises
- **Data residency**: Run in your jurisdiction
- **Air-gapped**: Works without internet
- **Existing infra**: Deploy to your K8s clusters

### For Platform Teams
- **White-label**: Offer Workers-compatible platform
- **Customize**: Add your own services
- **Control**: Full visibility and control

## Non-Goals

- **Replace Cloudflare**: CF is still best for global edge
- **100% feature parity day one**: We'll prioritize based on usage
- **Fork workerd**: We use it directly

## Relationship to dotdo

- **dotdo**: High-level DO framework (ORM, RPC, auth)
- **OpenFlare**: Low-level platform compatibility layer

dotdo will use OpenFlare for portable deployments.
