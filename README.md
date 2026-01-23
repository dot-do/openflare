<p align="center">
  <img src="https://raw.githubusercontent.com/openflare/openflare/main/docs/logo.svg" alt="OpenFlare Logo" width="200" />
</p>

<h1 align="center">OpenFlare</h1>

<p align="center">
  <strong>Run Cloudflare Workers anywhere. Your code. Your infrastructure. Your rules.</strong>
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> |
  <a href="#why-openflare">Why OpenFlare</a> |
  <a href="#features">Features</a> |
  <a href="#documentation">Docs</a> |
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/openflare/openflare/actions/workflows/test.yml"><img src="https://github.com/openflare/openflare/actions/workflows/test.yml/badge.svg" alt="CI/CD Pipeline" /></a>
  <img src="https://img.shields.io/badge/license-Apache%202.0-blue.svg" alt="License" />
  <img src="https://img.shields.io/badge/version-0.1.0-green.svg" alt="Version" />
  <img src="https://img.shields.io/badge/workerd-compatible-orange.svg" alt="workerd compatible" />
</p>

---

**You built something amazing on Cloudflare Workers. Now your enterprise customers need it deployed in their own data centers.**

OpenFlare is an open-source, API-compatible implementation of the Cloudflare Workers platform that runs on any infrastructure—Docker, Kubernetes, VMs, or bare metal.

```bash
# Same wrangler. Same code. Different destination.
export CLOUDFLARE_API_BASE_URL=http://your-openflare-instance
wrangler deploy
```

---

## The Problem

You chose Cloudflare Workers for good reasons: blazing fast cold starts, global edge distribution, and an elegant programming model with Durable Objects. But now you're facing challenges that Cloudflare alone can't solve:

### :lock: Vendor Lock-In
Your entire architecture depends on a single provider. What happens if pricing changes? What if you need features they won't build? Your Workers code is portable in theory—but in practice, you're locked in.

### :earth_americas: Data Residency Requirements
Enterprise customers in healthcare, finance, and government need data to stay within specific jurisdictions. "Trust us, it's compliant" isn't good enough for regulated industries. You need to prove exactly where data lives.

### :no_entry: Air-Gapped Environments
Defense contractors, secure facilities, and privacy-conscious organizations can't connect to public clouds. Period. Your Workers application is simply off the table for these customers.

### :money_with_wings: Cost at Scale
Cloudflare is cost-effective at moderate scale, but costs can become prohibitive for high-volume workloads. Running on your own infrastructure changes the economics entirely—and sometimes that's what the business needs.

**Without a solution, you're stuck choosing between the platform you love and the customers you need to serve.**

---

## The Solution

**OpenFlare gives you the freedom to run Cloudflare Workers anywhere while keeping everything you love about the platform.**

We don't reinvent the wheel—we stand on the shoulders of giants:

| Component | Source | License |
|-----------|--------|---------|
| **Runtime** | [workerd](https://github.com/cloudflare/workerd) | Apache 2.0 |
| **CLI** | [wrangler](https://github.com/cloudflare/workers-sdk) | Apache 2.0 |
| **Types** | [@cloudflare/workers-types](https://github.com/cloudflare/workerd) | Apache 2.0 |
| **State Persistence** | [Apache Iceberg](https://iceberg.apache.org/) | Apache 2.0 |

OpenFlare adds the missing pieces: a Cloudflare API-compatible server, portable Durable Objects state persistence via Iceberg, and tunnel abstractions for public access.

---

## Quick Start

### Option 1: Local Development

```bash
# Start OpenFlare locally
npx @openflare/api up

# In another terminal, deploy with standard wrangler
export CLOUDFLARE_API_BASE_URL=http://localhost:8787
wrangler deploy
```

### Option 2: Docker

```bash
# Pull and run
docker run -d -p 8787:8787 ghcr.io/openflare/openflare

# Deploy your Worker
export CLOUDFLARE_API_BASE_URL=http://localhost:8787
wrangler deploy
```

### Option 3: Kubernetes

```bash
# Install with Helm
helm repo add openflare https://charts.openflare.dev
helm install openflare openflare/openflare

# Deploy to your cluster
export CLOUDFLARE_API_BASE_URL=https://openflare.your-cluster.internal
wrangler deploy
```

### Option 4: With Public Tunnel

```bash
# Start with cloudflared tunnel (free)
npx @openflare/api up --tunnel=cloudflared

# Or use ngrok
npx @openflare/api up --tunnel=ngrok

# Wrangler just works
wrangler deploy
```

---

## Three Steps to Freedom

### 1. :package: Install OpenFlare
Deploy OpenFlare to your infrastructure of choice—Docker, Kubernetes, fly.io, or any VM. It runs alongside your existing systems with minimal configuration.

### 2. :arrow_right: Point Wrangler
Set one environment variable to redirect wrangler to your OpenFlare instance. No code changes required. No new tools to learn. Your existing workflow stays exactly the same.

### 3. :rocket: Deploy Anywhere
Run `wrangler deploy` exactly as you always have. Your Workers now run on your infrastructure, with your data staying precisely where you need it.

---

## Features

### :zap: Full Workers Runtime
Powered by **workerd**, the same V8-based runtime that runs Cloudflare Workers in production. This isn't a simulation—it's the real thing, open-sourced by Cloudflare under Apache 2.0.

### :floppy_disk: Durable Objects with Portable State
Your Durable Objects persist to **Apache Iceberg** format on any S3-compatible storage (AWS S3, MinIO, Cloudflare R2, and more). Move your data between providers without vendor lock-in. Restore from any snapshot.

### :globe_with_meridians: Multiple Tunnel Options
Expose your local or private OpenFlare instance to the internet via:
- **cloudflared** — Free, native Cloudflare integration
- **ngrok** — Easy setup, widely supported
- **tailscale** — Private mesh networking for teams

### :package: Complete Binding Support
All the bindings you rely on, implemented using Durable Objects as the primitive—exactly like Cloudflare does:

| Binding | Status | Implementation |
|---------|--------|----------------|
| **KV** | :white_check_mark: Supported | Built on Durable Objects |
| **R2** | :white_check_mark: Supported | S3-compatible adapter |
| **D1** | :white_check_mark: Supported | SQLite with DO persistence |
| **Queues** | :white_check_mark: Supported | DO-based message queue |
| **Workflows** | :construction: In Progress | DO-based step functions |
| **AI** | :construction: In Progress | Adapter for external AI APIs |

### :test_tube: Conformance-First Development
Every OpenFlare release passes a comprehensive test suite that runs against both Cloudflare and OpenFlare to ensure identical behavior. If it works on Cloudflare, it works on OpenFlare.

```bash
# Verify conformance yourself
OPENFLARE_TEST_TARGET=cloudflare pnpm test:conformance
OPENFLARE_TEST_TARGET=openflare pnpm test:conformance
```

---

## Architecture

```
                            Your Infrastructure
    ┌───────────────────────────────────────────────────────────────┐
    │                                                               │
    │   ┌─────────────────┐        ┌─────────────────────────────┐ │
    │   │     workerd     │        │    Iceberg State Store      │ │
    │   │  ┌───────────┐  │        │  ┌───────────────────────┐  │ │
    │   │  │  Workers  │  │───────>│  │  S3 / R2 / MinIO      │  │ │
    │   │  │  + DOs    │  │        │  │  (Any S3-compatible)  │  │ │
    │   │  └───────────┘  │        │  └───────────────────────┘  │ │
    │   └────────┬────────┘        └─────────────────────────────┘ │
    │            │                                                  │
    │            v                                                  │
    │   ┌─────────────────┐                                        │
    │   │ @openflare/api  │<─── Cloudflare API-compatible server   │
    │   └────────┬────────┘                                        │
    │            │                                                  │
    └────────────┼──────────────────────────────────────────────────┘
                 │
                 v
    ┌─────────────────────────────────────────────────────────────────┐
    │              Tunnel (cloudflared / ngrok / tailscale)           │
    └─────────────────────────────────────────────────────────────────┘
                 │
                 v
    ┌─────────────────────────────────────────────────────────────────┐
    │                          wrangler                               │
    │              CLOUDFLARE_API_BASE_URL=your-instance              │
    │                      (unchanged, just works)                    │
    └─────────────────────────────────────────────────────────────────┘
```

---

## Comparison

| Feature | Cloudflare | Miniflare | OpenFlare |
|---------|------------|-----------|-----------|
| **Production Runtime** | :white_check_mark: workerd | :white_check_mark: workerd | :white_check_mark: workerd |
| **Global Edge** | :white_check_mark: 300+ locations | :x: Local only | :construction: Your locations |
| **Durable Objects** | :white_check_mark: CF-managed | :warning: Single-machine | :white_check_mark: Iceberg persistence |
| **Self-Hosted** | :x: | :x: | :white_check_mark: |
| **Data Residency Control** | :warning: Limited | :white_check_mark: Local | :white_check_mark: Full control |
| **Air-Gapped Deployments** | :x: | :white_check_mark: | :white_check_mark: |
| **Standard wrangler CLI** | :white_check_mark: | :white_check_mark: | :white_check_mark: |
| **State Portability** | :x: Locked in | :x: | :white_check_mark: Iceberg |
| **Cost Model** | Pay-per-request | Free (dev only) | Your infrastructure |

---

## Package Ecosystem

```
@openflare/api         <- Cloudflare API-compatible server (core)
@openflare/do          <- Durable Objects + Iceberg persistence
@openflare/tunnel      <- cloudflared/ngrok/tailscale abstraction
@openflare/kv          <- Workers KV (built on DO)
@openflare/r2          <- R2-compatible storage interface
@openflare/d1          <- D1-compatible SQLite (built on DO)
@openflare/queues      <- Queues (built on DO)
@openflare/workflows   <- Workflows (built on DO)
@openflare/ai          <- AI inference adapters
@openflare/test        <- Conformance test suite
```

---

## What Success Looks Like

Imagine deploying your Workers application to:

:white_check_mark: **Your enterprise customer's private cloud** — They control their data, you control your code. Deal closed.

:white_check_mark: **A government-approved data center** — Full compliance with GDPR, HIPAA, FedRAMP, and data sovereignty requirements. Audit passed.

:white_check_mark: **Your own Kubernetes cluster** — Predictable costs, full observability, complete operational control. CFO happy.

:white_check_mark: **Multiple regions simultaneously** — Deploy to Cloudflare's edge AND your own infrastructure. Best of both worlds.

Your application runs identically everywhere. Same code, same APIs, same developer experience. Your team stays productive. Your customers stay happy.

---

## Documentation

- :rocket: **[Getting Started Guide](https://openflare.dev/docs/getting-started)** — Deploy your first Worker on OpenFlare
- :building_construction: **[Architecture Deep Dive](https://openflare.dev/docs/architecture)** — How OpenFlare works under the hood
- :cloud: **[Deployment Guides](https://openflare.dev/docs/deploy)** — Docker, Kubernetes, fly.io, and more
- :book: **[API Reference](https://openflare.dev/docs/api)** — Complete binding documentation
- :arrows_counterclockwise: **[Migration Guide](https://openflare.dev/docs/migration)** — Move from Cloudflare to OpenFlare

---

## Contributing

OpenFlare is open source and we welcome contributions! Priority areas:

1. **Conformance tests** — Especially for Durable Objects storage operations
2. **API server endpoints** — Help us achieve full wrangler compatibility
3. **Platform deployment configs** — Docker, K8s, fly.io, and beyond
4. **Documentation** — Tutorials, guides, and real-world examples

```bash
# Clone the repository
git clone https://github.com/openflare/openflare.git
cd openflare

# Install dependencies
pnpm install

# Run tests
pnpm test

# Start development server
pnpm dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for detailed guidelines.

---

## Community

- :speech_balloon: **[Discord](https://discord.gg/openflare)** — Chat with the community and get help
- :bulb: **[GitHub Discussions](https://github.com/openflare/openflare/discussions)** — Ask questions and share ideas
- :bird: **[Twitter/X](https://twitter.com/openflare)** — Follow for updates and announcements

---

## License

OpenFlare is open source under the [Apache 2.0 License](LICENSE).

---

<p align="center">
  <strong>Don't let your infrastructure choices limit your architecture.</strong>
  <br /><br />
  <a href="#quick-start">Get started with OpenFlare today.</a>
</p>
