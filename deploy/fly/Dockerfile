# =============================================================================
# fly.io Dockerfile - OpenFlare Multi-Region Deployment
# =============================================================================
# Optimized multi-stage build for minimal production image
#
# Targets:
# - Small image size (~150MB)
# - Fast cold starts
# - Security best practices
# - BuildKit cache support
# =============================================================================

# Build arguments
ARG NODE_VERSION=22
ARG PNPM_VERSION=9

# =============================================================================
# Stage 1: Base - Shared configuration
# =============================================================================
FROM node:${NODE_VERSION}-slim AS base

# Enable corepack for pnpm
ARG PNPM_VERSION
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate

WORKDIR /app

# =============================================================================
# Stage 2: Dependencies - Install all dependencies
# =============================================================================
FROM base AS deps

# Copy package manifests first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/*/package.json ./packages/

# Restore directory structure
RUN find packages -name "package.json" -exec sh -c 'mkdir -p $(dirname {})' \;

# Copy packages directory
COPY packages/ ./packages/

# Install all dependencies with BuildKit cache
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

# Prune dev dependencies
RUN pnpm prune --prod && \
    rm -rf /root/.local/share/pnpm/store

# =============================================================================
# Stage 4: Runtime - Minimal production image
# =============================================================================
FROM node:${NODE_VERSION}-slim AS runtime

# Labels for fly.io
LABEL fly.app="openflare"
LABEL org.opencontainers.image.title="openflare"
LABEL org.opencontainers.image.description="Stateless Durable Objects for fly.io"

WORKDIR /app

# Create non-root user and set up directories in one layer
RUN groupadd -r openflare && useradd -r -g openflare openflare \
    && mkdir -p /app/data \
    && chown -R openflare:openflare /app

# Copy production dependencies and built artifacts
COPY --from=builder --chown=openflare:openflare /app/node_modules ./node_modules
COPY --from=builder --chown=openflare:openflare /app/packages ./packages
COPY --from=builder --chown=openflare:openflare /app/dist ./dist
COPY --from=builder --chown=openflare:openflare /app/api ./api
COPY --from=builder --chown=openflare:openflare /app/package.json ./
COPY --from=builder --chown=openflare:openflare /app/wrangler.jsonc ./

# Environment variables
ENV NODE_ENV=production \
    PORT=8787 \
    # Optimize for fly.io
    FLY_ALLOC_ID="" \
    FLY_APP_NAME="" \
    FLY_REGION="" \
    # Disable npm update notifications
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    # Memory optimization
    NODE_OPTIONS="--max-old-space-size=384"

# Switch to non-root user
USER openflare

# Expose the application port
EXPOSE 8787

# Health check optimized for fly.io
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Graceful shutdown support
STOPSIGNAL SIGTERM

# Start the application
CMD ["node", "dist/server.js"]
