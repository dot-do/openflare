# OpenFlare

Portable Cloudflare Workers platform - run Workers and Durable Objects on any infrastructure.

## Package Ecosystem

```
@openflare/do          ← Foundation: Durable Objects runtime
    │
    ├── @openflare/workers     Workers runtime (future)
    ├── @openflare/kv          Key-Value storage (future)
    ├── @openflare/r2          Object storage (future)
    ├── @openflare/d1          SQLite database (future)
    ├── @openflare/queues      Message queues (future)
    ├── @openflare/workflows   Durable workflows (future)
    └── ...

@openflare/dev         ← Deploy everything anywhere
```

## Project Structure

```
openflare/
├── packages/
│   ├── do/                 # @openflare/do - Durable Objects runtime
│   │   ├── src/
│   │   │   ├── index.ts    # Package exports
│   │   │   ├── state/      # StatelessDOState (sql.js based)
│   │   │   ├── iceberg/    # Iceberg persistence adapter
│   │   │   └── fencing/    # Distributed lock manager
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── dev/                # @openflare/dev - CLI tool (openflare.dev)
│       ├── src/
│       │   ├── cli.ts      # Main entry (binary: openflare)
│       │   ├── index.ts    # Programmatic API
│       │   └── commands/
│       ├── package.json
│       └── tsconfig.json
├── app/                    # Fumadocs documentation site
├── docs/                   # MDX documentation content
├── deploy/                 # Deployment configs (Docker, K8s, fly.io, etc.)
├── VISION.md               # Project vision and package ecosystem
├── ROADMAP.md              # Implementation roadmap
└── pnpm-workspace.yaml     # Monorepo config
```

## Standing on Giants

OpenFlare leverages existing open-source projects:

| Project | What it provides | How OpenFlare uses it |
|---------|------------------|----------------------|
| **workerd** | Workers runtime | Run Workers anywhere workerd runs |
| **miniflare** | Local DO simulator | Development and testing |
| **sql.js** | WebAssembly SQLite | DO storage on non-CF platforms |

**OpenFlare's unique contributions:**
1. **Iceberg persistence** - Portable state snapshots
2. **Platform orchestration** - Deploy workerd on Docker, K8s, fly.io
3. **Unified CLI** - Single tool for any platform
4. **JWT auth layer** - No credentials management

## Key Packages

### @openflare/do

Core Durable Objects runtime:

```typescript
import { StatelessDOState } from '@openflare/do';
import { IcebergAdapter } from '@openflare/do/iceberg';
import { FencingManager } from '@openflare/do/fencing';
```

### @openflare/dev

```bash
npm install -g @openflare/dev

openflare login              # OAuth authentication
openflare deploy             # Deploy to Cloudflare (default)
openflare deploy -p docker   # Deploy to Docker
openflare deploy -p k8s      # Deploy to Kubernetes
openflare deploy -p fly      # Deploy to fly.io
```

## Development Commands

```bash
# Install all dependencies
pnpm install

# Build packages
pnpm -r build

# Run docs dev server
pnpm dev

# Build static docs site
pnpm build
```

## Source Code to Extract from dotdo

All in `~/projects/dotdo/.worktrees/v1/objects/`:

| File | Lines | Target |
|------|-------|--------|
| `StatelessDOState.ts` | 449 | `@openflare/do` |
| `persistence/iceberg-state.ts` | 219 | `@openflare/do/iceberg` |
| `unified-storage/in-memory-state-manager.ts` | 776 | `@openflare/do` |
| `primitives/storage-adapter.ts` | 293 | `@openflare/do` |

## Test Execution Guidelines

**CRITICAL: Vitest/Vite consume significant memory.** Follow these rules to prevent system resource exhaustion:

1. **Never run multiple vitest instances in parallel** - Each vitest process can consume 1-2GB+ RAM
2. **Use `npx vitest run` (not watch mode)** - Watch mode keeps processes running
3. **Run ONE test file at a time** when dispatching subagents
4. **Kill orphaned processes** if tests hang: `pkill -9 -f vitest; pkill -9 -f vite`

**For subagents running tests:**
```bash
# GOOD: Run specific test file
npx vitest run test/specific.test.ts

# BAD: Run all tests in multiple packages simultaneously
pnpm -r test  # This spawns multiple vitest instances

# GOOD: Run tests sequentially if needed
cd packages/do && npx vitest run && cd ../api && npx vitest run
```

**Memory limits:**
- Single vitest: ~1-2GB RAM
- Multiple parallel vitest: Can exceed 100GB RAM
- If system becomes unresponsive: `pkill -9 -f vitest`

## Conventions

- All packages use `@openflare/*` npm scope
- ESM only (`"type": "module"`)
- TypeScript strict mode
- Monorepo with pnpm workspaces
- Everything builds on DO as the primitive
