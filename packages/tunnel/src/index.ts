/**
 * @openflare/tunnel - Secure tunnel integrations for local development
 *
 * Provides automatic configuration and management of tunnel providers (Cloudflare Tunnel, ngrok, Tailscale)
 * to expose local development servers to the internet.
 *
 * @example Auto-configure tunnel with best available provider
 * ```typescript
 * import { createAutoTunnel } from '@openflare/tunnel';
 *
 * // Automatically detect and use best available tunnel provider
 * const tunnel = await createAutoTunnel({
 *   port: 8080,
 *   subdomain: 'my-app' // Optional: request specific subdomain
 * });
 *
 * console.log(`Tunnel active at: ${tunnel.url}`);
 * console.log(`Provider: ${tunnel.provider}`);
 *
 * // Use tunnel URL for webhooks, OAuth callbacks, etc.
 * const webhookUrl = `${tunnel.url}/api/webhook`;
 *
 * // Cleanup when done
 * await tunnel.close();
 * ```
 *
 * @example Using specific tunnel provider
 * ```typescript
 * import { CloudflaredTunnel, NgrokTunnel } from '@openflare/tunnel';
 *
 * // Use Cloudflare Tunnel (cloudflared)
 * const cfTunnel = new CloudflaredTunnel({
 *   port: 8080,
 *   hostname: 'my-app.example.com'
 * });
 *
 * await cfTunnel.start();
 * console.log('Cloudflare tunnel:', cfTunnel.connection?.url);
 *
 * // Or use ngrok
 * const ngrokTunnel = new NgrokTunnel({
 *   port: 8080,
 *   authToken: process.env.NGROK_AUTH_TOKEN,
 *   subdomain: 'my-app' // Requires paid plan
 * });
 *
 * await ngrokTunnel.start();
 * console.log('ngrok tunnel:', ngrokTunnel.connection?.url);
 * ```
 *
 * @example Detecting available tunnel providers
 * ```typescript
 * import {
 *   detectAvailableProviders,
 *   hasAnyTunnelProvider,
 *   getSupportedProviders
 * } from '@openflare/tunnel';
 *
 * // Check if any tunnel provider is installed
 * if (!await hasAnyTunnelProvider()) {
 *   console.error('No tunnel provider found. Please install cloudflared, ngrok, or tailscale.');
 *   process.exit(1);
 * }
 *
 * // Get all supported providers
 * const supported = getSupportedProviders();
 * console.log('Supported:', supported); // ['cloudflared', 'ngrok', 'tailscale']
 *
 * // Detect which providers are actually installed
 * const available = await detectAvailableProviders();
 * console.log('Available:', available); // e.g., ['cloudflared', 'ngrok']
 * ```
 *
 * @example Using tunnel pool for load balancing
 * ```typescript
 * import { TunnelPool } from '@openflare/tunnel';
 *
 * // Create pool with multiple tunnel connections
 * const pool = new TunnelPool({
 *   port: 8080,
 *   minConnections: 2,
 *   maxConnections: 5,
 *   providers: ['cloudflared', 'ngrok']
 * });
 *
 * await pool.initialize();
 *
 * // Get pool statistics
 * const stats = pool.getStats();
 * console.log(`Active tunnels: ${stats.active}`);
 * console.log(`Total requests: ${stats.requests}`);
 *
 * // Get a tunnel URL (round-robin)
 * const url = pool.getUrl();
 * console.log('Using tunnel:', url);
 *
 * // Cleanup
 * await pool.close();
 * ```
 *
 * @example Managed tunnel with automatic reconnection
 * ```typescript
 * import { createManagedTunnel } from '@openflare/tunnel';
 *
 * // Create tunnel with health checking and auto-reconnect
 * const tunnel = await createManagedTunnel({
 *   port: 8080,
 *   provider: 'cloudflared',
 *   healthCheck: {
 *     enabled: true,
 *     interval: 30000, // Check every 30 seconds
 *     timeout: 5000
 *   },
 *   reconnect: {
 *     enabled: true,
 *     maxAttempts: 5,
 *     delay: 2000
 *   }
 * });
 *
 * console.log('Managed tunnel ready:', tunnel.url);
 *
 * // Tunnel will automatically reconnect if connection drops
 * ```
 *
 * @example Using with Cloudflare Tunnel (cloudflared) configuration file
 * ```typescript
 * import { CloudflaredTunnel } from '@openflare/tunnel';
 *
 * const tunnel = new CloudflaredTunnel({
 *   port: 8080,
 *   configPath: './cloudflared-config.yml',
 *   credentialsPath: './tunnel-credentials.json'
 * });
 *
 * await tunnel.start();
 * console.log('Tunnel URL:', tunnel.connection?.url);
 *
 * // Monitor tunnel health
 * setInterval(async () => {
 *   const healthy = await tunnel.healthCheck();
 *   console.log('Tunnel healthy:', healthy);
 * }, 30000);
 * ```
 *
 * @example Integration with development server
 * ```typescript
 * import { createAutoTunnel } from '@openflare/tunnel';
 * import { createApiServer } from '@openflare/api';
 *
 * // Start API server
 * const server = await createApiServer({ port: 8080 });
 * console.log('Server listening on port 8080');
 *
 * // Create tunnel to expose it
 * const tunnel = await createAutoTunnel({ port: 8080 });
 * console.log(`Public URL: ${tunnel.url}`);
 *
 * // Handle shutdown gracefully
 * process.on('SIGTERM', async () => {
 *   console.log('Shutting down...');
 *   await tunnel.close();
 *   await server.close();
 * });
 * ```
 *
 * @packageDocumentation
 */

// Core types
export type {
  Tunnel,
  TunnelConfig,
  TunnelConnection,
  TunnelProvider,
  TunnelProviderName,
} from './types.js';

// Base class and error types
export {
  BaseTunnel,
  TunnelError,
  DEFAULT_CONNECTION_TIMEOUT,
  DEFAULT_SHUTDOWN_TIMEOUT,
  DEFAULT_HEALTH_CHECK_INTERVAL,
  type TunnelErrorCode,
  type BaseTunnelOptions,
} from './base.js';

// Providers
export {
  CloudflaredTunnel,
  cloudflaredProvider,
  type CloudflaredConfig,
} from './cloudflared.js';

export {
  NgrokTunnel,
  ngrokProvider,
  type NgrokConfig,
} from './ngrok.js';

export {
  TailscaleTunnel,
  tailscaleProvider,
  type TailscaleConfig,
} from './tailscale.js';

// Auto-configuration
export {
  detectAvailableProviders,
  getProvider,
  autoSelectProvider,
  createAutoTunnel,
  hasAnyTunnelProvider,
  getSupportedProviders,
  getDefaultPriority,
  type AutoConfigOptions,
} from './auto-config.js';

// Connection pooling and management
export {
  TunnelPool,
  createManagedTunnel,
  type PoolConfig,
  type PoolStats,
} from './pool.js';
