#!/bin/sh
# =============================================================================
# OpenFlare Container Entrypoint
#
# Handles:
# - Runtime initialization and configuration
# - Health check setup
# - Graceful shutdown with state persistence
# =============================================================================

set -e

# -----------------------------------------------------------------------------
# Configuration (from environment variables)
# -----------------------------------------------------------------------------

OPENFLARE_RUNTIME_ENABLED="${OPENFLARE_RUNTIME_ENABLED:-true}"
OPENFLARE_CHECKPOINT_INTERVAL_MS="${OPENFLARE_CHECKPOINT_INTERVAL_MS:-60000}"
OPENFLARE_AUTO_PERSIST="${OPENFLARE_AUTO_PERSIST:-true}"
OPENFLARE_AUTO_ACQUIRE_LOCK="${OPENFLARE_AUTO_ACQUIRE_LOCK:-true}"
OPENFLARE_LOCK_TTL_MS="${OPENFLARE_LOCK_TTL_MS:-30000}"
OPENFLARE_SHUTDOWN_TIMEOUT_MS="${OPENFLARE_SHUTDOWN_TIMEOUT_MS:-30000}"

# Storage configuration
STORAGE_BACKEND="${STORAGE_BACKEND:-minio}"
ICEBERG_ENABLED="${ICEBERG_ENABLED:-true}"

# Health check state file
HEALTH_STATE_FILE="/tmp/openflare_runtime_ready"

# -----------------------------------------------------------------------------
# Logging Utilities
# -----------------------------------------------------------------------------

log_info() {
  echo "[$(date -Iseconds)] [INFO] $*"
}

log_warn() {
  echo "[$(date -Iseconds)] [WARN] $*" >&2
}

log_error() {
  echo "[$(date -Iseconds)] [ERROR] $*" >&2
}

# -----------------------------------------------------------------------------
# Runtime Initialization
# -----------------------------------------------------------------------------

initialize_runtime() {
  log_info "Initializing OpenFlare runtime..."

  # Validate required environment variables
  if [ "$ICEBERG_ENABLED" = "true" ]; then
    if [ "$STORAGE_BACKEND" != "local" ]; then
      if [ -z "$R2_ENDPOINT" ] && [ -z "$S3_ENDPOINT" ]; then
        log_error "Storage endpoint not configured (R2_ENDPOINT or S3_ENDPOINT required)"
        return 1
      fi
    fi
  fi

  # Create required directories
  mkdir -p /app/data/iceberg
  mkdir -p /app/data/wal
  mkdir -p /app/data/checkpoints

  # Wait for storage backend to be available
  if [ "$STORAGE_BACKEND" = "minio" ]; then
    wait_for_storage "http://minio:9000/minio/health/live" 30
  elif [ -n "$R2_ENDPOINT" ] || [ -n "$S3_ENDPOINT" ]; then
    ENDPOINT="${R2_ENDPOINT:-$S3_ENDPOINT}"
    # S3 endpoints typically respond to HEAD requests on root
    wait_for_storage_s3 "$ENDPOINT" 30
  fi

  log_info "Runtime initialized successfully"
  log_info "  - Storage backend: $STORAGE_BACKEND"
  log_info "  - Iceberg enabled: $ICEBERG_ENABLED"
  log_info "  - Checkpoint interval: ${OPENFLARE_CHECKPOINT_INTERVAL_MS}ms"
  log_info "  - Auto-persist: $OPENFLARE_AUTO_PERSIST"

  # Mark runtime as ready for health checks
  touch "$HEALTH_STATE_FILE"

  return 0
}

# -----------------------------------------------------------------------------
# Storage Availability Check
# -----------------------------------------------------------------------------

wait_for_storage() {
  local endpoint="$1"
  local timeout="$2"
  local elapsed=0

  log_info "Waiting for storage backend at $endpoint..."

  while [ $elapsed -lt $timeout ]; do
    if wget --spider --quiet "$endpoint" 2>/dev/null; then
      log_info "Storage backend is available"
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done

  log_warn "Storage backend not available after ${timeout}s (continuing anyway)"
  return 0  # Continue even if storage is not immediately available
}

wait_for_storage_s3() {
  local endpoint="$1"
  local timeout="$2"
  local elapsed=0

  log_info "Waiting for S3-compatible storage at $endpoint..."

  while [ $elapsed -lt $timeout ]; do
    # Try a simple HEAD request to the endpoint
    if wget --spider --quiet --timeout=2 "$endpoint" 2>/dev/null || \
       wget --spider --quiet --timeout=2 "${endpoint}/" 2>/dev/null; then
      log_info "S3-compatible storage is available"
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done

  log_warn "S3-compatible storage not available after ${timeout}s (continuing anyway)"
  return 0  # Continue even if storage is not immediately available
}

# -----------------------------------------------------------------------------
# Graceful Shutdown Handler
# -----------------------------------------------------------------------------

# Track child process PID
APP_PID=""

shutdown_handler() {
  log_info "Received shutdown signal, initiating graceful shutdown..."

  # Remove health state file to fail health checks
  rm -f "$HEALTH_STATE_FILE"

  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    log_info "Sending SIGTERM to application (PID: $APP_PID)..."

    # Send SIGTERM to allow graceful shutdown
    kill -TERM "$APP_PID"

    # Wait for process to exit with timeout
    local timeout_seconds=$((OPENFLARE_SHUTDOWN_TIMEOUT_MS / 1000))
    local elapsed=0

    while [ $elapsed -lt $timeout_seconds ]; do
      if ! kill -0 "$APP_PID" 2>/dev/null; then
        log_info "Application exited gracefully"
        break
      fi
      sleep 1
      elapsed=$((elapsed + 1))
    done

    # Force kill if still running
    if kill -0 "$APP_PID" 2>/dev/null; then
      log_warn "Application did not exit within timeout, sending SIGKILL..."
      kill -KILL "$APP_PID" 2>/dev/null || true
    fi
  fi

  log_info "Shutdown complete"
  exit 0
}

# Register signal handlers
trap shutdown_handler SIGTERM SIGINT SIGQUIT

# -----------------------------------------------------------------------------
# Health Check Endpoint (for liveness probe)
# -----------------------------------------------------------------------------

# Health check is handled by the application itself via /health endpoint
# This file indicates runtime initialization is complete
check_runtime_ready() {
  [ -f "$HEALTH_STATE_FILE" ]
}

# -----------------------------------------------------------------------------
# Main Entry Point
# -----------------------------------------------------------------------------

main() {
  log_info "Starting OpenFlare container..."
  log_info "  - Runtime enabled: $OPENFLARE_RUNTIME_ENABLED"
  log_info "  - Node environment: ${NODE_ENV:-development}"

  # Initialize runtime if enabled
  if [ "$OPENFLARE_RUNTIME_ENABLED" = "true" ]; then
    if ! initialize_runtime; then
      log_error "Runtime initialization failed"
      exit 1
    fi
  else
    # Still mark as ready even if runtime is disabled
    touch "$HEALTH_STATE_FILE"
  fi

  # Export runtime configuration for the application
  export OPENFLARE_RUNTIME_READY="true"

  log_info "Starting application..."

  # Execute the main command
  if [ $# -eq 0 ]; then
    # Default command: start workerd via wrangler
    exec npx wrangler dev --local --port "${PORT:-8787}" --ip "0.0.0.0" &
    APP_PID=$!
  else
    # Custom command passed as arguments
    "$@" &
    APP_PID=$!
  fi

  log_info "Application started (PID: $APP_PID)"

  # Wait for the application process
  wait "$APP_PID"
  EXIT_CODE=$?

  log_info "Application exited with code: $EXIT_CODE"
  exit $EXIT_CODE
}

# Run main with all arguments
main "$@"
