# @openflare/tunnel

Tunnel integrations for OpenFlare - cloudflared, ngrok, and tailscale support. Expose local development servers to the internet through secure tunnels.

## Installation

```bash
npm install @openflare/tunnel
```

## Basic Usage

```typescript
import { createAutoTunnel } from '@openflare/tunnel';

// Automatically detect and use the best available provider
const tunnel = await createAutoTunnel({ port: 8080 });
const connection = await tunnel.connect();

console.log(`Your app is available at: ${connection.url}`);

// Cleanup when done
process.on('SIGINT', async () => {
  await tunnel.disconnect();
  process.exit(0);
});
```

## API Overview

### Auto-Configuration

- `createAutoTunnel(config)` - Create tunnel with auto-detected provider
- `detectAvailableProviders()` - Detect installed providers
- `autoSelectProvider()` - Select best available provider
- `hasAnyTunnelProvider()` - Check if any provider is available

### Providers

- `CloudflaredTunnel` - Cloudflare Tunnel (cloudflared)
- `NgrokTunnel` - ngrok tunnels
- `TailscaleTunnel` - Tailscale Funnel

### Connection Pooling

- `TunnelPool` - Manage multiple tunnel connections
- `createManagedTunnel(config)` - Create a managed tunnel

## Supported Providers

| Provider | Binary | Features |
|----------|--------|----------|
| `cloudflared` | `cloudflared` | Free, fast, Cloudflare integration |
| `ngrok` | `ngrok` | Inspect traffic, custom domains |
| `tailscale` | `tailscale` | Private networking, ACLs |

## Provider-Specific Configuration

### Cloudflared

```typescript
import { CloudflaredTunnel } from '@openflare/tunnel';

const tunnel = new CloudflaredTunnel({
  port: 8080,
  hostname: 'my-app.example.com', // Optional custom hostname
  protocol: 'http',
});

const connection = await tunnel.connect();
```

### ngrok

```typescript
import { NgrokTunnel } from '@openflare/tunnel';

const tunnel = new NgrokTunnel({
  port: 8080,
  authtoken: process.env.NGROK_AUTHTOKEN,
  region: 'us',
  subdomain: 'my-app', // Requires paid plan
});

const connection = await tunnel.connect();
```

### Tailscale

```typescript
import { TailscaleTunnel } from '@openflare/tunnel';

const tunnel = new TailscaleTunnel({
  port: 8080,
  funnel: true, // Enable Tailscale Funnel for public access
});

const connection = await tunnel.connect();
```

## Auto-Detection

The package automatically detects available providers:

```typescript
import { detectAvailableProviders, autoSelectProvider } from '@openflare/tunnel';

// Get all available providers
const providers = await detectAvailableProviders();
console.log(providers); // ['cloudflared', 'ngrok']

// Auto-select the best one
const provider = autoSelectProvider();
console.log(provider); // 'cloudflared'
```

## Connection Pool

Manage multiple tunnels:

```typescript
import { TunnelPool } from '@openflare/tunnel';

const pool = new TunnelPool({
  maxConnections: 5,
  healthCheckInterval: 30000,
});

// Add tunnels to the pool
await pool.add('api', { port: 3000 });
await pool.add('web', { port: 8080 });

// Get connection URLs
const apiUrl = pool.getUrl('api');
const webUrl = pool.getUrl('web');

// Get pool statistics
const stats = pool.getStats();
console.log(stats);
// { active: 2, healthy: 2, failed: 0 }

// Remove a tunnel
await pool.remove('api');

// Shutdown all tunnels
await pool.shutdown();
```

## Error Handling

```typescript
import { TunnelError, createAutoTunnel } from '@openflare/tunnel';

try {
  const tunnel = await createAutoTunnel({ port: 8080 });
  await tunnel.connect();
} catch (error) {
  if (error instanceof TunnelError) {
    switch (error.code) {
      case 'PROVIDER_NOT_FOUND':
        console.log('No tunnel provider installed');
        break;
      case 'CONNECTION_FAILED':
        console.log('Failed to establish tunnel');
        break;
      case 'TIMEOUT':
        console.log('Connection timed out');
        break;
    }
  }
}
```

## Configuration Options

```typescript
interface TunnelConfig {
  port: number;              // Local port to expose
  protocol?: 'http' | 'https'; // Protocol (default: 'http')
  hostname?: string;         // Custom hostname
  provider?: TunnelProviderName; // Force specific provider
}

interface BaseTunnelOptions {
  connectionTimeout?: number;    // Connection timeout (default: 30000)
  shutdownTimeout?: number;      // Shutdown timeout (default: 5000)
  healthCheckInterval?: number;  // Health check interval (default: 10000)
}
```

## Provider Priority

When auto-selecting, providers are prioritized:

1. `cloudflared` - Free, fast, no account required
2. `ngrok` - Widely available, good debugging
3. `tailscale` - Requires Tailscale setup

Override the priority:

```typescript
import { createAutoTunnel } from '@openflare/tunnel';

const tunnel = await createAutoTunnel({
  port: 8080,
  provider: 'ngrok', // Force ngrok even if cloudflared is available
});
```

## Documentation

For full documentation, visit [openflare.dev/docs/tunnel](https://openflare.dev/docs/tunnel).

## License

MIT
