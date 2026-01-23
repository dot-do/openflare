/**
 * Tailscale Funnel integration
 *
 * Uses Tailscale Funnel for secure tunnel creation within a tailnet.
 * Tailscale provides encrypted connections with identity-based access
 * control and automatic HTTPS certificate management.
 */

import { spawn, exec, execSync, type ChildProcess } from 'child_process';
import type { Tunnel, TunnelConfig, TunnelConnection, TunnelProvider } from './types.js';
import { TunnelError, DEFAULT_CONNECTION_TIMEOUT, DEFAULT_SHUTDOWN_TIMEOUT } from './base.js';

/** URL pattern for Tailscale ts.net domains */
const TAILSCALE_URL_PATTERN = /https:\/\/[a-zA-Z0-9.-]+\.ts\.net(:\d+)?/;

/**
 * Configuration options specific to Tailscale
 */
export interface TailscaleConfig extends TunnelConfig {
  /** Use Funnel (public) vs Serve (tailnet only) */
  funnel?: boolean;
  /** Allow LAN access */
  allowLan?: boolean;
}

/**
 * Tailscale tunnel implementation
 *
 * Creates tunnels using Tailscale Funnel for public access or
 * Tailscale Serve for tailnet-only access.
 *
 * @example
 * ```typescript
 * const tunnel = new TailscaleTunnel({
 *   port: 3000,
 *   funnel: true // Enable public access
 * });
 * const connection = await tunnel.connect();
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // Later...
 * await tunnel.disconnect();
 * ```
 */
export class TailscaleTunnel implements Tunnel {
  private process: ChildProcess | null = null;
  private tunnelUrl: string | null = null;
  private isConnected: boolean = false;
  private useFunnel: boolean;
  private connectionTimeout: number;
  private shutdownTimeout: number;

  constructor(private config: TailscaleConfig) {
    // Default to funnel: true for public access
    this.useFunnel = config.funnel !== false;
    this.connectionTimeout = DEFAULT_CONNECTION_TIMEOUT;
    this.shutdownTimeout = DEFAULT_SHUTDOWN_TIMEOUT;
  }

  /**
   * Create and start the Tailscale tunnel
   *
   * Spawns the tailscale serve/funnel process and parses output
   * for the public URL.
   */
  async connect(): Promise<TunnelConnection> {
    const command = this.useFunnel ? 'funnel' : 'serve';
    const args = [command, String(this.config.port)];

    return new Promise<TunnelConnection>((resolve, reject) => {
      let timeoutId: NodeJS.Timeout | null = null;
      let proc: ChildProcess;
      let stderrOutput = '';

      const cleanup = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      try {
        proc = spawn('tailscale', args, {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        this.process = proc;
      } catch (error) {
        const spawnError = error as NodeJS.ErrnoException;
        if (spawnError.code === 'ENOENT') {
          reject(
            new TunnelError(
              'tailscale binary not found. Please install tailscale.',
              'BINARY_NOT_FOUND',
              'tailscale',
              spawnError
            )
          );
          return;
        }
        reject(
          new TunnelError(
            `Failed to spawn tailscale: ${spawnError.message}`,
            'PROCESS_ERROR',
            'tailscale',
            spawnError
          )
        );
        return;
      }

      if (!proc) {
        reject(
          new TunnelError(
            'Failed to spawn tailscale process',
            'PROCESS_ERROR',
            'tailscale'
          )
        );
        return;
      }

      // Set connection timeout
      timeoutId = setTimeout(() => {
        cleanup();
        if (this.process) {
          this.process.kill('SIGTERM');
          this.process = null;
        }
        reject(
          new TunnelError(
            'Connection timeout: tailscale failed to establish tunnel',
            'CONNECTION_TIMEOUT',
            'tailscale'
          )
        );
      }, this.connectionTimeout);

      // Handle output to extract URL
      const handleOutput = (data: Buffer) => {
        const output = data.toString();
        const urlMatch = output.match(TAILSCALE_URL_PATTERN);
        if (urlMatch && !this.tunnelUrl) {
          this.tunnelUrl = urlMatch[0];
          this.isConnected = true;
          cleanup();
          resolve({
            url: this.tunnelUrl,
            process: this.process,
            connected: true,
          });
        }
      };

      if (proc.stdout) {
        proc.stdout.on('data', handleOutput);
      }

      if (proc.stderr) {
        proc.stderr.on('data', (data: Buffer) => {
          stderrOutput += data.toString();
          // Also check stderr for URL
          handleOutput(data);
        });
      }

      // Handle process errors
      proc.on('error', (error: NodeJS.ErrnoException) => {
        cleanup();
        if (error.code === 'ENOENT') {
          reject(
            new TunnelError(
              'tailscale binary not found. Please install tailscale.',
              'BINARY_NOT_FOUND',
              'tailscale',
              error
            )
          );
        } else {
          reject(
            new TunnelError(
              `tailscale process error: ${error.message}`,
              'PROCESS_ERROR',
              'tailscale',
              error
            )
          );
        }
      });

      // Handle process exit
      proc.on('exit', (code, signal) => {
        if (!this.isConnected && code !== 0) {
          cleanup();
          reject(this.createExitError(code, stderrOutput));
        }
      });
    });
  }

  /**
   * Create an appropriate error for Tailscale exit scenarios
   */
  private createExitError(code: number | null, stderrOutput: string): TunnelError {
    if (stderrOutput.includes('not logged in') || stderrOutput.toLowerCase().includes('authenticate')) {
      return new TunnelError(
        'Not logged into tailscale. Please authenticate first.',
        'AUTH_FAILED',
        'tailscale'
      );
    }

    if (stderrOutput.includes('Funnel not available') || stderrOutput.includes('HTTPS must be enabled')) {
      return new TunnelError(
        'Funnel not enabled. HTTPS must be enabled on your tailnet.',
        'CONFIG_ERROR',
        'tailscale'
      );
    }

    if (stderrOutput.includes('access denied') || stderrOutput.includes('ACL')) {
      return new TunnelError(
        'Access denied by ACL. Check your tailnet permissions.',
        'AUTH_FAILED',
        'tailscale'
      );
    }

    if (stderrOutput.includes('MagicDNS')) {
      return new TunnelError(
        'MagicDNS must be enabled on your tailnet.',
        'CONFIG_ERROR',
        'tailscale'
      );
    }

    if (stderrOutput.includes('certificate') || stderrOutput.includes('HTTPS certificate')) {
      return new TunnelError(
        'HTTPS certificate not ready. Please wait and try again.',
        'CONFIG_ERROR',
        'tailscale'
      );
    }

    if (stderrOutput.includes('daemon') || stderrOutput.includes('tailscaled')) {
      return new TunnelError(
        'Failed to connect to tailscaled daemon. Is it running?',
        'CONNECTION_FAILED',
        'tailscale'
      );
    }

    return new TunnelError(
      `tailscale exited with code ${code}: ${stderrOutput}`,
      'CONNECTION_FAILED',
      'tailscale'
    );
  }

  /**
   * Get the public URL of the tunnel
   *
   * @throws {TunnelError} If tunnel is not connected
   */
  async getUrl(): Promise<string> {
    if (!this.isConnected || !this.tunnelUrl) {
      throw new TunnelError(
        'Tunnel is not connected. Call connect() first.',
        'NOT_CONNECTED',
        'tailscale'
      );
    }
    return this.tunnelUrl;
  }

  /**
   * Gracefully disconnect the Tailscale tunnel
   *
   * Runs `tailscale serve/funnel off` to clean up and then
   * terminates the process.
   */
  async disconnect(): Promise<void> {
    const command = this.useFunnel ? 'funnel' : 'serve';

    // First, run tailscale serve/funnel off to properly clean up
    return new Promise<void>((resolve) => {
      exec(`tailscale ${command} ${this.config.port} off`, (error) => {
        // Kill the process if it's still running
        if (this.process) {
          const timeoutId = setTimeout(() => {
            if (this.process) {
              this.process.kill('SIGKILL');
            }
            this.process = null;
            this.tunnelUrl = null;
            this.isConnected = false;
            resolve();
          }, this.shutdownTimeout);

          this.process.on('exit', () => {
            clearTimeout(timeoutId);
            this.process = null;
            this.tunnelUrl = null;
            this.isConnected = false;
            resolve();
          });

          this.process.kill('SIGTERM');
        } else {
          this.tunnelUrl = null;
          this.isConnected = false;
          resolve();
        }
      });
    });
  }

  /**
   * Check if Tailscale is available and connected
   *
   * Verifies both that the binary exists and that the daemon is running.
   */
  async isAvailable(): Promise<boolean> {
    try {
      // First check if tailscale binary exists
      const cmd = process.platform === 'win32' ? 'where tailscale' : 'which tailscale';
      execSync(cmd, { stdio: 'pipe' });

      // Then check if tailscale is running/connected
      const status = execSync('tailscale status', { stdio: 'pipe' }).toString();
      return status.toLowerCase().includes('running') || !status.toLowerCase().includes('stopped');
    } catch {
      return false;
    }
  }

  /**
   * Check if Funnel is enabled on the tailnet
   *
   * Queries the serve status to determine if Funnel can be used.
   */
  async isFunnelEnabled(): Promise<boolean> {
    try {
      const output = execSync('tailscale serve status --json', { stdio: 'pipe' }).toString();
      const status = JSON.parse(output);
      // Check if Funnel is enabled for any port
      if (status.Funnel && Object.keys(status.Funnel).length > 0) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Get the tailnet domain for this machine
   *
   * Returns the DNS name assigned by Tailscale (e.g., machine.tailnet.ts.net).
   *
   * @throws {TunnelError} If not connected to tailnet
   */
  async getTailnetDomain(): Promise<string> {
    try {
      const output = execSync('tailscale status --json', { stdio: 'pipe' }).toString();
      const status = JSON.parse(output);
      if (status.Self && status.Self.DNSName) {
        // Remove trailing dot from DNS name
        return status.Self.DNSName.replace(/\.$/, '');
      }
      throw new TunnelError(
        'Could not get tailnet domain: not connected',
        'NOT_CONNECTED',
        'tailscale'
      );
    } catch (error) {
      if (error instanceof TunnelError) {
        throw error;
      }
      throw new TunnelError(
        'Could not get tailnet domain: not connected to tailnet',
        'NOT_CONNECTED',
        'tailscale',
        error instanceof Error ? error : new Error(String(error))
      );
    }
  }

  /**
   * Get current connection state
   */
  get connected(): boolean {
    return this.isConnected;
  }

  /**
   * Get the tunnel URL (synchronous, may be null if not connected)
   */
  get url(): string | null {
    return this.tunnelUrl;
  }
}

/**
 * Tailscale tunnel provider instance
 *
 * Use this with the auto-config system or directly to create tunnels.
 *
 * @example
 * ```typescript
 * if (await tailscaleProvider.isAvailable()) {
 *   const tunnel = tailscaleProvider.create({ port: 3000 });
 *   await tunnel.connect();
 * }
 * ```
 */
export const tailscaleProvider: TunnelProvider = {
  name: 'tailscale',

  /**
   * Create a new Tailscale tunnel instance
   */
  create(config: TunnelConfig) {
    return new TailscaleTunnel(config);
  },

  /**
   * Check if Tailscale is available and connected
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where tailscale' : 'which tailscale';
      execSync(cmd, { stdio: 'pipe' });
      // Also check if tailscale is running
      const status = execSync('tailscale status', { stdio: 'pipe' }).toString();
      return !status.toLowerCase().includes('stopped');
    } catch {
      return false;
    }
  },
};

export { TailscaleTunnel as default };
