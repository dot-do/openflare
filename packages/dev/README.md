# @openflare/dev

OpenFlare developer CLI - deploy Durable Objects to any platform with Iceberg snapshot support.

## Installation

```bash
npm install -g @openflare/dev
```

## CLI Usage

### Authentication

```bash
# Login via OAuth
openflare login

# Logout
openflare logout

# Show current token (for debugging)
openflare token
```

### Deployment

```bash
# Deploy to Cloudflare (default)
openflare deploy

# Deploy to a specific platform
openflare deploy --platform docker
openflare deploy --platform k8s
openflare deploy --platform fly

# Deploy to a specific environment
openflare deploy --env staging
openflare deploy --env production

# Dry run (show what would be deployed)
openflare deploy --dry-run
```

### Supported Platforms

| Platform | Description |
|----------|-------------|
| `cloudflare` | Cloudflare Workers with Durable Objects |
| `docker` | Docker containers with docker-compose |
| `k8s` | Kubernetes with Helm charts |
| `fly` | fly.io with persistent volumes |
| `vercel` | Vercel Edge Functions |
| `render` | Render Docker deployment |
| `railway` | Railway deployment |

### Configuration

```bash
# Set a configuration value
openflare config set storage.bucket my-bucket
openflare config set iceberg.autoCheckpoint true

# Get a configuration value
openflare config get storage.bucket

# List all configuration
openflare config list

# Reset to defaults
openflare config reset
```

### Snapshot Management

```bash
# List all snapshots
openflare snapshot list

# List snapshots for a specific DO
openflare snapshot list my-do-id

# Restore a DO to a specific snapshot
openflare snapshot restore my-do-id snap-123

# Export snapshot to file
openflare snapshot export my-do-id
openflare snapshot export my-do-id -o backup.tar.gz
```

## Programmatic API

```typescript
import { deploy, login, getDeployer, SUPPORTED_PLATFORMS } from '@openflare/dev';

// Deploy programmatically
await deploy({
  platform: 'docker',
  env: 'staging',
});

// Get a specific deployer
const deployer = getDeployer('k8s');
await deployer.deploy(context);

// Check supported platforms
console.log(SUPPORTED_PLATFORMS);
// ['cloudflare', 'docker', 'k8s', 'fly', 'vercel', 'render', 'railway']
```

## API Overview

### Authentication

- `login()` - Authenticate via OAuth
- `logout()` - Clear stored credentials
- `token()` - Get current token
- `getStoredToken()` - Get stored access token
- `ensureValidToken()` - Ensure token is valid, refresh if needed

### Deployment

- `deploy(options)` - Deploy to a platform
- `getDeployer(platform)` - Get a platform-specific deployer
- `isPlatformSupported(platform)` - Check if platform is supported

### Configuration

- `config(action, key?, value?)` - Manage CLI configuration
- `snapshot(action, doId?, snapshotId?)` - Manage snapshots

### Error Handling

- `OpenFlareError` - Base error class
- `AuthenticationError` - Authentication failed
- `ConfigurationError` - Configuration invalid
- `DeploymentError` - Deployment failed
- `NetworkError` - Network request failed
- `ValidationError` - Validation failed

## Documentation

For full documentation, visit [openflare.dev/docs/cli](https://openflare.dev/docs/cli).

## License

MIT
