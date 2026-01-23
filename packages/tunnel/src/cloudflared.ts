/**
 * Cloudflared tunnel integration
 *
 * Uses cloudflared quick tunnels for zero-config tunnel creation.
 * Cloudflared is Cloudflare's official tunnel client that provides
 * secure, authenticated tunnels to expose local services.
 */

import { execSync } from 'child_process';
import type { TunnelConfig, TunnelProvider } from './types.js';
import { BaseTunnel, TunnelError, type BaseTunnelOptions } from './base.js';

/** URL pattern for cloudflared quick tunnels */
const CLOUDFLARED_URL_PATTERN = /https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/;

/**
 * Configuration options specific to cloudflared
 */
export interface CloudflaredConfig extends TunnelConfig {
  /** Custom tunnel name (for named tunnels) */
  tunnelName?: string;
  /** Cloudflare credentials file path */
  credentialsFile?: string;
}

/**
 * Cloudflared tunnel implementation
 *
 * Creates quick tunnels using cloudflared's zero-config mode.
 * For production use, consider using named tunnels with authentication.
 *
 * @example
 * ```typescript
 * const tunnel = new CloudflaredTunnel({ port: 8080 });
 * const connection = await tunnel.connect();
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // Later...
 * await tunnel.disconnect();
 * ```
 */
export class CloudflaredTunnel extends BaseTunnel {
  constructor(config: CloudflaredConfig, options?: BaseTunnelOptions) {
    super(config, options);
  }

  /**
   * Get the binary name for cloudflared
   */
  protected getBinaryName(): string {
    return 'cloudflared';
  }

  /**
   * Get spawn arguments for cloudflared tunnel command
   */
  protected getSpawnArgs(): string[] {
    const hostname = this.config.hostname || 'localhost';
    const localUrl = `http://${hostname}:${this.config.port}`;
    return ['tunnel', '--url', localUrl];
  }

  /**
   * Parse the tunnel URL from cloudflared output
   *
   * Cloudflared outputs the URL to stderr with an INF prefix
   */
  protected parseUrlFromOutput(output: string): string | null {
    const match = output.match(CLOUDFLARED_URL_PATTERN);
    return match ? match[0] : null;
  }

  /**
   * Create an error for cloudflared exit scenarios
   */
  protected createExitError(code: number | null, stderrOutput: string): TunnelError {
    // Check for specific cloudflared error messages
    if (stderrOutput.includes('failed to connect')) {
      return new TunnelError(
        'Failed to connect to Cloudflare network',
        'CONNECTION_FAILED',
        'cloudflared'
      );
    }

    if (stderrOutput.includes('authentication') || stderrOutput.includes('credentials')) {
      return new TunnelError(
        'Cloudflare authentication failed',
        'AUTH_FAILED',
        'cloudflared'
      );
    }

    return new TunnelError(
      `cloudflared exited unexpectedly with code ${code}`,
      'CONNECTION_FAILED',
      'cloudflared'
    );
  }

  /**
   * Check if cloudflared is available on the system
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where cloudflared' : 'which cloudflared';
      execSync(cmd, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Cloudflared tunnel provider instance
 *
 * Use this with the auto-config system or directly to create tunnels.
 *
 * @example
 * ```typescript
 * if (await cloudflaredProvider.isAvailable()) {
 *   const tunnel = cloudflaredProvider.create({ port: 3000 });
 *   await tunnel.connect();
 * }
 * ```
 */
export const cloudflaredProvider: TunnelProvider = {
  name: 'cloudflared',

  /**
   * Create a new cloudflared tunnel instance
   */
  create(config: TunnelConfig) {
    return new CloudflaredTunnel(config);
  },

  /**
   * Check if cloudflared is available on the system
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where cloudflared' : 'which cloudflared';
      execSync(cmd, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  },
};

export { CloudflaredTunnel as default };
