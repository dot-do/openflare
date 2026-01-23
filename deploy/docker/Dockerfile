# =============================================================================
# openflare - Production Dockerfile (Optimized)
# Stateless Durable Objects running on workerd/miniflare
# =============================================================================
#
# Optimization targets:
# - Multi-stage build with shared base for cache efficiency
# - Minimal layers in final image
# - Proper layer ordering for cache utilization
# - Alpine-based images for smaller size
# - Non-root user for security
#
# Runtime integration:
# - @openflare/runtime initialization via entrypoint
# - Graceful shutdown with state persistence
# - Health checks verify runtime readiness
# =============================================================================

# Build-time configuration via ARG
ARG NODE_VERSION=22
ARG PNPM_VERSION=9
ARG PORT=8787
ARG OPENFLARE_ENV=production

# =============================================================================
# Stage 1: Base - Shared base image for consistency
# =============================================================================
FROM node:${NODE_VERSION}-alpine AS base

# Enable corepack for pnpm (faster than npm install -g pnpm)
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate

WORKDIR /app

# =============================================================================
# Stage 2: Dependencies - Install all dependencies for building
# =============================================================================
FROM base AS deps

# Install build tools for native modules (combined for fewer layers)
RUN apk add --no-cache --virtual .build-deps \
    python3 \
    make \
    g++ \
    git

# Copy package manifests first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Copy package.json files from all packages (for workspace resolution)
COPY packages/*/package.json ./packages/
# Restore directory structure for packages
RUN find packages -name "package.json" -exec sh -c 'mkdir -p $(dirname {})' \;

# Actually copy the packages directory structure
COPY packages ./packages

# Install all dependencies (dev + prod) for building
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# =============================================================================
# Stage 3: Builder - Build the application
# =============================================================================
FROM deps AS builder

# Copy source code
COPY . .

# Build the application
RUN pnpm run build

# Prune dev dependencies after build and clean up cache
RUN pnpm prune --prod && \
    rm -rf /root/.local/share/pnpm/store && \
    npm cache clean --force 2>/dev/null || true

# =============================================================================
# Stage 4: Runtime - Minimal production image
# =============================================================================
FROM node:22-alpine AS runtime

# Labels for container metadata
LABEL org.opencontainers.image.title="openflare" \
      org.opencontainers.image.description="Stateless Durable Objects on any platform" \
      org.opencontainers.image.vendor="openflare" \
      org.opencontainers.image.source="https://github.com/openflare/openflare"

WORKDIR /app

# Install runtime dependencies and create user in single layer
RUN apk add --no-cache \
      wget \
      ca-certificates \
      tini \
    && addgroup -g 1001 -S openflare \
    && adduser -S openflare -u 1001 -G openflare \
    && mkdir -p /app/data \
    && chown -R openflare:openflare /app

# Copy production dependencies and built artifacts from builder
COPY --from=builder --chown=openflare:openflare /app/node_modules ./node_modules
COPY --from=builder --chown=openflare:openflare /app/packages ./packages
COPY --from=builder --chown=openflare:openflare /app/dist ./dist
COPY --from=builder --chown=openflare:openflare /app/api ./api
COPY --from=builder --chown=openflare:openflare /app/package.json ./
COPY --from=builder --chown=openflare:openflare /app/wrangler.jsonc ./

# Copy additional runtime directories if they exist
COPY --from=builder --chown=openflare:openflare /app/objects ./objects
COPY --from=builder --chown=openflare:openflare /app/types ./types
COPY --from=builder --chown=openflare:openflare /app/workflows ./workflows
COPY --from=builder --chown=openflare:openflare /app/workers ./workers

# Copy entrypoint script
COPY --chown=openflare:openflare deploy/docker/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

# Environment variables (combined for single layer)
ENV NODE_ENV=production \
    PORT=8787 \
    LOG_LEVEL=info \
    # Disable npm update check for faster startup
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    # Reduce memory footprint
    NODE_OPTIONS="--max-old-space-size=384" \
    # OpenFlare runtime configuration
    OPENFLARE_RUNTIME_ENABLED=true \
    OPENFLARE_CHECKPOINT_INTERVAL_MS=60000 \
    OPENFLARE_AUTO_PERSIST=true \
    OPENFLARE_AUTO_ACQUIRE_LOCK=true \
    OPENFLARE_LOCK_TTL_MS=30000 \
    OPENFLARE_SHUTDOWN_TIMEOUT_MS=30000 \
    # Iceberg storage configuration
    ICEBERG_ENABLED=true \
    STORAGE_BACKEND=r2

# Create persistent storage directories
RUN mkdir -p /app/data/iceberg /app/data/wal /app/data/checkpoints \
    && chown -R openflare:openflare /app/data

# Switch to non-root user
USER openflare

# Expose workerd port
EXPOSE 8787

# Health check: verify both application and runtime readiness
# The health check verifies:
# 1. Runtime initialization is complete (via /tmp/openflare_runtime_ready file)
# 2. Application is responsive (via /health endpoint)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD test -f /tmp/openflare_runtime_ready && wget --no-verbose --tries=1 --spider http://localhost:8787/health || exit 1

# Use tini as init system for proper signal handling
# This ensures SIGTERM is properly forwarded to the entrypoint
ENTRYPOINT ["/sbin/tini", "--"]

# Run through entrypoint script for runtime initialization and graceful shutdown
CMD ["/app/entrypoint.sh"]
