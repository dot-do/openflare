#!/bin/bash
# =============================================================================
# fly.io Deployment Script - OpenFlare Multi-Region Deployment
# =============================================================================
# Usage:
#   ./fly-deploy.sh                    # Standard deployment
#   ./fly-deploy.sh --multi-region     # Deploy to all regions
#   ./fly-deploy.sh --bluegreen        # Blue-green deployment
#   ./fly-deploy.sh --canary           # Canary deployment (10% traffic)
#   ./fly-deploy.sh --rollback         # Rollback to previous version
#   ./fly-deploy.sh --status           # Show deployment status
# =============================================================================
set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# =============================================================================
# Configuration
# =============================================================================
APP_NAME="${FLY_APP_NAME:-openflare}"
STAGING_APP_NAME="${APP_NAME}-staging"
PRIMARY_REGION="${FLY_PRIMARY_REGION:-iad}"

# Multi-region configuration (global coverage)
REGIONS_AMERICAS="iad,lax,gru"        # US East, US West, South America
REGIONS_EUROPE="lhr,fra,cdg"          # London, Frankfurt, Paris
REGIONS_ASIA_PACIFIC="nrt,sin,syd"    # Tokyo, Singapore, Sydney
ALL_REGIONS="${PRIMARY_REGION},lax,lhr,nrt,syd,gru"

# Machines per region
MACHINES_PER_REGION="${FLY_MACHINES_PER_REGION:-2}"
MACHINES_PRIMARY="${FLY_MACHINES_PRIMARY:-3}"

# Deployment timeouts
DEPLOY_TIMEOUT="${FLY_DEPLOY_TIMEOUT:-300}"
HEALTH_CHECK_TIMEOUT="${FLY_HEALTH_CHECK_TIMEOUT:-60}"

# =============================================================================
# Helper Functions
# =============================================================================
print_header() {
    echo -e "${BLUE}========================================${NC}"
    echo -e "${BLUE}  $1${NC}"
    echo -e "${BLUE}========================================${NC}"
    echo ""
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_info() {
    echo -e "${CYAN}ℹ $1${NC}"
}

check_prerequisites() {
    # Check if fly CLI is installed
    if ! command -v fly &> /dev/null; then
        print_error "fly CLI is not installed"
        echo "Install with: curl -L https://fly.io/install.sh | sh"
        exit 1
    fi

    # Check if logged in
    if ! fly auth whoami &> /dev/null; then
        print_error "Not logged in to fly.io"
        echo "Run: fly auth login"
        exit 1
    fi

    print_success "Logged in as: $(fly auth whoami)"
}

check_secret() {
    fly secrets list -a "$1" 2>/dev/null | grep -q "^$2" || return 1
}

check_required_secrets() {
    local app="$1"
    local missing=0

    echo "Checking required secrets for $app..."

    if ! check_secret "$app" "TURSO_URL"; then
        print_error "Missing: TURSO_URL"
        missing=1
    fi

    if ! check_secret "$app" "TURSO_TOKEN"; then
        print_error "Missing: TURSO_TOKEN"
        missing=1
    fi

    if [ $missing -eq 1 ]; then
        echo ""
        print_warning "Please set required secrets:"
        echo "  fly secrets set TURSO_URL=libsql://your-db.turso.io -a $app"
        echo "  fly secrets set TURSO_TOKEN=your-token -a $app"
        echo ""
        print_info "Optional secrets:"
        echo "  fly secrets set R2_ACCESS_KEY=... R2_SECRET_KEY=... R2_ENDPOINT=... -a $app"
        echo "  fly secrets set OPENAI_API_KEY=... -a $app"
        echo "  fly secrets set ANTHROPIC_API_KEY=... -a $app"
        return 1
    fi

    print_success "All required secrets are set"
    return 0
}

ensure_app_exists() {
    local app="$1"
    if ! fly apps list 2>/dev/null | grep -q "^$app"; then
        print_info "Creating app: $app"
        fly apps create "$app" --org personal
    fi
}

wait_for_health() {
    local app="$1"
    local timeout="$2"
    local url="https://$app.fly.dev/api/health"

    print_info "Waiting for health check at $url..."

    local start_time=$(date +%s)
    while true; do
        if curl -sf "$url" > /dev/null 2>&1; then
            print_success "Health check passed!"
            return 0
        fi

        local elapsed=$(($(date +%s) - start_time))
        if [ $elapsed -ge $timeout ]; then
            print_error "Health check timed out after ${timeout}s"
            return 1
        fi

        echo -n "."
        sleep 5
    done
}

# =============================================================================
# Deployment Functions
# =============================================================================
deploy_standard() {
    print_header "Standard Deployment"

    ensure_app_exists "$APP_NAME"
    check_required_secrets "$APP_NAME" || exit 1

    echo ""
    print_info "Deploying to $APP_NAME..."
    echo ""

    fly deploy \
        --app "$APP_NAME" \
        --strategy rolling \
        --wait-timeout "$DEPLOY_TIMEOUT"

    print_success "Deployment complete!"
}

deploy_multi_region() {
    print_header "Multi-Region Deployment"

    ensure_app_exists "$APP_NAME"
    check_required_secrets "$APP_NAME" || exit 1

    echo ""
    print_info "Deploying to $APP_NAME..."
    echo ""

    fly deploy \
        --app "$APP_NAME" \
        --strategy rolling \
        --wait-timeout "$DEPLOY_TIMEOUT"

    echo ""
    print_info "Scaling to multiple regions..."

    # Scale primary region with more machines
    echo "  Scaling $PRIMARY_REGION (primary) to $MACHINES_PRIMARY machines..."
    fly scale count "$MACHINES_PRIMARY" --region "$PRIMARY_REGION" -a "$APP_NAME" --yes 2>/dev/null || true

    # Scale all other regions
    IFS=',' read -ra REGIONS <<< "$ALL_REGIONS"
    for region in "${REGIONS[@]}"; do
        if [ "$region" != "$PRIMARY_REGION" ]; then
            echo "  Scaling $region to $MACHINES_PER_REGION machines..."
            fly scale count "$MACHINES_PER_REGION" --region "$region" -a "$APP_NAME" --yes 2>/dev/null || true
        fi
    done

    print_success "Multi-region deployment complete!"
}

deploy_bluegreen() {
    print_header "Blue-Green Deployment"

    # Step 1: Ensure both apps exist
    ensure_app_exists "$APP_NAME"
    ensure_app_exists "$STAGING_APP_NAME"

    # Step 2: Copy secrets to staging if they don't exist
    print_info "Syncing secrets to staging..."
    if ! check_secret "$STAGING_APP_NAME" "TURSO_URL"; then
        print_warning "Staging app missing secrets. Please set them manually:"
        echo "  fly secrets set TURSO_URL=... TURSO_TOKEN=... -a $STAGING_APP_NAME"
        exit 1
    fi

    # Step 3: Deploy to staging
    echo ""
    print_info "Deploying to staging ($STAGING_APP_NAME)..."
    fly deploy \
        --app "$STAGING_APP_NAME" \
        --strategy immediate \
        --wait-timeout "$DEPLOY_TIMEOUT"

    # Step 4: Wait for staging health check
    if ! wait_for_health "$STAGING_APP_NAME" "$HEALTH_CHECK_TIMEOUT"; then
        print_error "Staging deployment failed health check. Aborting swap."
        exit 1
    fi

    # Step 5: Prompt for confirmation
    echo ""
    print_warning "Ready to swap production and staging."
    print_info "Current production: https://$APP_NAME.fly.dev"
    print_info "New version (staging): https://$STAGING_APP_NAME.fly.dev"
    echo ""
    read -p "Proceed with swap? [y/N] " -n 1 -r
    echo ""

    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        print_warning "Swap cancelled. Staging app remains available for testing."
        exit 0
    fi

    # Step 6: Perform the swap
    print_info "Swapping production and staging..."
    fly apps swap "$APP_NAME" "$STAGING_APP_NAME"

    print_success "Blue-green deployment complete!"
    print_info "New production: https://$APP_NAME.fly.dev"
    print_info "Previous version (now staging): https://$STAGING_APP_NAME.fly.dev"
    echo ""
    print_info "To rollback, run: ./fly-deploy.sh --rollback"
}

deploy_canary() {
    print_header "Canary Deployment"

    ensure_app_exists "$APP_NAME"
    check_required_secrets "$APP_NAME" || exit 1

    echo ""
    print_info "Deploying canary (10% traffic)..."
    echo ""

    fly deploy \
        --app "$APP_NAME" \
        --strategy canary \
        --canary-target 10 \
        --wait-timeout "$DEPLOY_TIMEOUT"

    echo ""
    print_success "Canary deployment started!"
    print_info "10% of traffic is now routed to the new version."
    print_info "Monitor metrics and then promote or rollback:"
    echo "  Promote: fly deploy --app $APP_NAME --strategy canary --canary-target 100"
    echo "  Rollback: fly deploy --app $APP_NAME --strategy canary --canary-target 0"
}

rollback() {
    print_header "Rollback Deployment"

    # Check if staging app exists (from blue-green)
    if fly apps list 2>/dev/null | grep -q "^$STAGING_APP_NAME"; then
        print_info "Blue-green rollback: Swapping back to previous version..."
        fly apps swap "$STAGING_APP_NAME" "$APP_NAME"
        print_success "Rollback complete! Production restored to previous version."
    else
        # Standard rollback using fly releases
        print_info "Rolling back to previous release..."
        fly releases -a "$APP_NAME" --image
        echo ""
        read -p "Enter release version to rollback to (e.g., v5): " version
        fly deploy --app "$APP_NAME" --image "registry.fly.io/$APP_NAME:$version"
        print_success "Rollback complete!"
    fi
}

show_status() {
    print_header "Deployment Status"

    print_info "App: $APP_NAME"
    print_info "URL: https://$APP_NAME.fly.dev"
    echo ""

    fly status -a "$APP_NAME"

    echo ""
    print_info "Machines by region:"
    fly machines list -a "$APP_NAME" --json 2>/dev/null | \
        jq -r 'group_by(.region) | .[] | "\(.[0].region): \(length) machines"' 2>/dev/null || \
        fly machines list -a "$APP_NAME"

    echo ""
    print_info "Recent releases:"
    fly releases -a "$APP_NAME" | head -10
}

print_usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --standard      Standard rolling deployment (default)"
    echo "  --multi-region  Deploy to all configured regions"
    echo "  --bluegreen     Blue-green deployment with staging app"
    echo "  --canary        Canary deployment (10% traffic initially)"
    echo "  --rollback      Rollback to previous version"
    echo "  --status        Show deployment status"
    echo "  --help          Show this help message"
    echo ""
    echo "Environment variables:"
    echo "  FLY_APP_NAME           App name (default: openflare)"
    echo "  FLY_PRIMARY_REGION     Primary region (default: iad)"
    echo "  FLY_MACHINES_PER_REGION Machines per region (default: 2)"
    echo "  FLY_MACHINES_PRIMARY   Machines in primary region (default: 3)"
    echo "  FLY_DEPLOY_TIMEOUT     Deployment timeout in seconds (default: 300)"
}

# =============================================================================
# Main
# =============================================================================
print_header "OpenFlare fly.io Deployment"

check_prerequisites

case "${1:-}" in
    --multi-region)
        deploy_multi_region
        ;;
    --bluegreen)
        deploy_bluegreen
        ;;
    --canary)
        deploy_canary
        ;;
    --rollback)
        rollback
        ;;
    --status)
        show_status
        ;;
    --help)
        print_usage
        exit 0
        ;;
    --standard|"")
        deploy_standard
        ;;
    *)
        print_error "Unknown option: $1"
        print_usage
        exit 1
        ;;
esac

echo ""
print_header "Deployment Summary"
echo -e "  App:      ${BLUE}$APP_NAME${NC}"
echo -e "  URL:      ${BLUE}https://$APP_NAME.fly.dev${NC}"
echo -e "  Health:   ${BLUE}https://$APP_NAME.fly.dev/api/health${NC}"
echo -e "  Dashboard: ${BLUE}https://fly.io/apps/$APP_NAME${NC}"
echo ""

# Show final status
fly status -a "$APP_NAME" 2>/dev/null || true
