/**
 * Common types for tunnel integrations
 *
 * This module defines the core interfaces used by all tunnel providers
 * in the @openflare/tunnel package.
 */

/**
 * Configuration for creating a tunnel
 *
 * Contains the basic settings needed to establish a tunnel connection.
 * Provider-specific configurations extend this interface with additional options.
 */
export interface TunnelConfig {
  /** Local port to expose through the tunnel */
  port: number;

  /**
   * Optional hostname for the local service
   * @default 'localhost'
   */
  hostname?: string;

  /**
   * Protocol to use for the local connection
   * @default 'http'
   */
  protocol?: 'http' | 'https';
}

/**
 * Represents an active tunnel connection
 *
 * Returned by `Tunnel.connect()` with information about the established tunnel.
 */
export interface TunnelConnection {
  /** The public URL of the tunnel (e.g., https://xyz.trycloudflare.com) */
  url: string;

  /** The underlying tunnel process or connection handle (provider-specific) */
  process?: unknown;

  /** Whether the tunnel is currently connected */
  connected: boolean;
}

/**
 * Core interface for all tunnel implementations
 *
 * All tunnel providers (cloudflared, ngrok, tailscale) implement this interface,
 * providing a consistent API for tunnel management.
 *
 * @example
 * ```typescript
 * const tunnel: Tunnel = new CloudflaredTunnel({ port: 8080 });
 *
 * // Check availability
 * if (await tunnel.isAvailable()) {
 *   // Connect
 *   const connection = await tunnel.connect();
 *   console.log(`Tunnel URL: ${connection.url}`);
 *
 *   // Use the tunnel...
 *
 *   // Disconnect when done
 *   await tunnel.disconnect();
 * }
 * ```
 */
export interface Tunnel {
  /**
   * Create and start the tunnel connection
   *
   * Spawns the tunnel process and waits for it to establish a connection.
   * Returns the connection details including the public URL.
   *
   * @returns Promise resolving to the tunnel connection details
   * @throws {TunnelError} If the connection fails or times out
   */
  connect(): Promise<TunnelConnection>;

  /**
   * Get the public URL of the tunnel
   *
   * Only valid after `connect()` has been called successfully.
   *
   * @returns Promise resolving to the public URL string
   * @throws {TunnelError} If the tunnel is not connected
   */
  getUrl(): Promise<string>;

  /**
   * Gracefully shutdown the tunnel
   *
   * Terminates the tunnel process and cleans up resources.
   * Safe to call multiple times.
   */
  disconnect(): Promise<void>;

  /**
   * Check if the tunnel binary is available on the system
   *
   * Verifies that the required binary (cloudflared, ngrok, or tailscale)
   * is installed and accessible in the PATH.
   *
   * @returns Promise resolving to true if the binary is available
   */
  isAvailable(): Promise<boolean>;
}

/**
 * Factory interface for creating tunnel instances
 *
 * Each tunnel type (cloudflared, ngrok, tailscale) has a provider that
 * implements this interface. Used by the auto-configuration system to
 * detect and select available providers.
 *
 * @example
 * ```typescript
 * // Using a provider directly
 * if (await cloudflaredProvider.isAvailable()) {
 *   const tunnel = cloudflaredProvider.create({ port: 3000 });
 *   await tunnel.connect();
 * }
 *
 * // Using auto-selection
 * const provider = await autoSelectProvider();
 * if (provider) {
 *   const tunnel = provider.create({ port: 3000 });
 *   await tunnel.connect();
 * }
 * ```
 */
export interface TunnelProvider {
  /** Name of the tunnel provider (e.g., 'cloudflared', 'ngrok', 'tailscale') */
  name: string;

  /**
   * Create a new tunnel instance
   *
   * @param config - Configuration for the tunnel
   * @returns A new Tunnel instance (not yet connected)
   */
  create(config: TunnelConfig): Tunnel;

  /**
   * Check if this provider is available on the system
   *
   * Verifies that the required binary is installed and any
   * provider-specific requirements are met (e.g., tailscale daemon running).
   *
   * @returns Promise resolving to true if the provider can be used
   */
  isAvailable(): Promise<boolean>;
}

/**
 * Union type of all supported tunnel provider names
 *
 * Used for type-safe provider selection and configuration.
 */
export type TunnelProviderName = 'cloudflared' | 'ngrok' | 'tailscale';
