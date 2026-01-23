/**
 * Auto-configuration for tunnel providers
 *
 * Provides automatic detection and selection of available tunnel providers.
 * The system checks for installed binaries and selects the best available
 * option based on a configurable priority order.
 *
 * Default priority order: cloudflared > tailscale > ngrok
 *
 * @example
 * ```typescript
 * // Auto-detect and create a tunnel
 * const tunnel = await createAutoTunnel({ port: 8080 });
 *
 * // Or with custom preferences
 * const tunnel = await createAutoTunnel(
 *   { port: 8080 },
 *   { preferredOrder: ['ngrok', 'cloudflared'] }
 * );
 * ```
 */

import type { Tunnel, TunnelConfig, TunnelProvider, TunnelProviderName } from './types.js';
import { cloudflaredProvider } from './cloudflared.js';
import { ngrokProvider } from './ngrok.js';
import { tailscaleProvider } from './tailscale.js';
import { TunnelError } from './base.js';

/**
 * Options for auto-configuration
 */
export interface AutoConfigOptions {
  /**
   * Preferred provider order (first available wins)
   *
   * If not specified, uses the default order: cloudflared, tailscale, ngrok
   */
  preferredOrder?: TunnelProviderName[];

  /**
   * Providers to exclude from auto-detection
   *
   * These providers will be skipped even if installed.
   */
  exclude?: TunnelProviderName[];
}

/**
 * Default provider priority order
 *
 * cloudflared is preferred because:
 * - Free, no account required for quick tunnels
 * - Reliable and fast
 * - Good developer experience
 *
 * tailscale is second because:
 * - Secure by default (requires auth)
 * - Good for team environments
 *
 * ngrok is last because:
 * - Often requires account/auth token
 * - Session limits on free tier
 */
const DEFAULT_PRIORITY: TunnelProviderName[] = ['cloudflared', 'tailscale', 'ngrok'];

/**
 * Registry of all available providers
 */
const PROVIDERS: Readonly<Record<TunnelProviderName, TunnelProvider>> = {
  cloudflared: cloudflaredProvider,
  ngrok: ngrokProvider,
  tailscale: tailscaleProvider,
};

/**
 * Set of valid provider names for validation
 */
const VALID_PROVIDERS = new Set<string>(['cloudflared', 'ngrok', 'tailscale']);

/**
 * Check if a string is a valid provider name
 *
 * @param name - The name to check
 * @returns true if the name is a valid provider name
 */
function isValidProviderName(name: string): name is TunnelProviderName {
  return VALID_PROVIDERS.has(name);
}

/**
 * Detect all available tunnel providers on the system
 *
 * Checks all providers in parallel for efficient detection.
 *
 * @returns Array of available provider names
 *
 * @example
 * ```typescript
 * const available = await detectAvailableProviders();
 * console.log('Available providers:', available);
 * // => ['cloudflared', 'ngrok']
 * ```
 */
export async function detectAvailableProviders(): Promise<TunnelProviderName[]> {
  const checks = await Promise.all(
    DEFAULT_PRIORITY.map(async (name) => {
      try {
        const available = await PROVIDERS[name].isAvailable();
        return available ? name : null;
      } catch {
        return null;
      }
    })
  );

  return checks.filter((name): name is TunnelProviderName => name !== null);
}

/**
 * Get a provider instance by name
 *
 * @param name - The provider name
 * @returns The provider instance
 * @throws {TunnelError} If the provider name is unknown
 *
 * @example
 * ```typescript
 * const provider = getProvider('cloudflared');
 * const tunnel = provider.create({ port: 8080 });
 * ```
 */
export function getProvider(name: TunnelProviderName): TunnelProvider {
  const provider = PROVIDERS[name];
  if (!provider) {
    throw new TunnelError(
      `Unknown tunnel provider: ${name}. Valid providers: ${Array.from(VALID_PROVIDERS).join(', ')}`,
      'CONFIG_ERROR',
      name
    );
  }
  return provider;
}

/**
 * Build the effective provider order from options
 *
 * Filters out invalid names and excluded providers.
 */
function buildProviderOrder(options: AutoConfigOptions): TunnelProviderName[] {
  const { preferredOrder, exclude = [] } = options;

  // Use provided order or fall back to default
  const baseOrder =
    preferredOrder && preferredOrder.length > 0 ? preferredOrder : DEFAULT_PRIORITY;

  // Create exclusion set for O(1) lookup
  const excludeSet = new Set(exclude);

  // Filter to valid, non-excluded providers
  return baseOrder.filter(
    (name) => isValidProviderName(name) && !excludeSet.has(name)
  );
}

/**
 * Auto-select the best available tunnel provider
 *
 * Checks providers in order of preference and returns the first available one.
 *
 * @param options - Auto-configuration options
 * @returns The first available provider, or null if none available
 *
 * @example
 * ```typescript
 * const provider = await autoSelectProvider();
 * if (provider) {
 *   console.log(`Using provider: ${provider.name}`);
 * } else {
 *   console.log('No tunnel provider available');
 * }
 * ```
 */
export async function autoSelectProvider(
  options: AutoConfigOptions = {}
): Promise<TunnelProvider | null> {
  const order = buildProviderOrder(options);

  // Return early if all providers are excluded
  if (order.length === 0) {
    return null;
  }

  // Check each provider in priority order
  for (const name of order) {
    const provider = PROVIDERS[name];
    try {
      if (await provider.isAvailable()) {
        return provider;
      }
    } catch {
      // Provider check failed, continue to next
    }
  }

  return null;
}

/**
 * Create a tunnel using the best available provider
 *
 * Automatically detects available providers and creates a tunnel
 * using the first one that's available.
 *
 * @param config - Tunnel configuration
 * @param options - Auto-configuration options
 * @returns A new Tunnel instance (not yet connected)
 * @throws {TunnelError} If no provider is available
 *
 * @example
 * ```typescript
 * // Basic usage
 * const tunnel = await createAutoTunnel({ port: 8080 });
 * const connection = await tunnel.connect();
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // With preferences
 * const tunnel = await createAutoTunnel(
 *   { port: 3000 },
 *   { preferredOrder: ['ngrok'], exclude: ['tailscale'] }
 * );
 * ```
 */
export async function createAutoTunnel(
  config: TunnelConfig,
  options: AutoConfigOptions = {}
): Promise<Tunnel> {
  const provider = await autoSelectProvider(options);

  if (!provider) {
    const order = buildProviderOrder(options);
    const providerList = order.length > 0 ? order.join(', ') : 'all excluded';
    throw new TunnelError(
      `No tunnel provider available. Checked: ${providerList}. Please install cloudflared, ngrok, or tailscale.`,
      'BINARY_NOT_FOUND',
      'auto-config'
    );
  }

  return provider.create(config);
}

/**
 * Check if any tunnel provider is available
 *
 * Quick check that short-circuits on the first available provider.
 * More efficient than `detectAvailableProviders()` when you only need
 * to know if at least one provider exists.
 *
 * @returns true if at least one provider is available
 *
 * @example
 * ```typescript
 * if (await hasAnyTunnelProvider()) {
 *   // Safe to create a tunnel
 *   const tunnel = await createAutoTunnel({ port: 8080 });
 * } else {
 *   console.log('Please install cloudflared, ngrok, or tailscale');
 * }
 * ```
 */
export async function hasAnyTunnelProvider(): Promise<boolean> {
  // Check in priority order, short-circuit on first available
  for (const name of DEFAULT_PRIORITY) {
    try {
      if (await PROVIDERS[name].isAvailable()) {
        return true;
      }
    } catch {
      // Provider check failed, continue to next
    }
  }

  return false;
}

/**
 * Get the list of all supported provider names
 *
 * @returns Array of all supported provider names
 */
export function getSupportedProviders(): TunnelProviderName[] {
  return [...DEFAULT_PRIORITY];
}

/**
 * Get the default provider priority order
 *
 * @returns Array of provider names in default priority order
 */
export function getDefaultPriority(): TunnelProviderName[] {
  return [...DEFAULT_PRIORITY];
}
