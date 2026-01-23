/**
 * ngrok tunnel integration
 *
 * Uses ngrok for tunnel creation with authentication support.
 * ngrok provides secure tunnels with features like custom domains,
 * request inspection, and traffic analytics.
 */

import { spawn, exec, execSync, type ChildProcess } from 'child_process';
import type { Tunnel, TunnelConfig, TunnelConnection, TunnelProvider } from './types.js';
import { TunnelError, DEFAULT_CONNECTION_TIMEOUT, DEFAULT_SHUTDOWN_TIMEOUT } from './base.js';

/** Default interval between API poll retries */
const API_RETRY_INTERVAL = 200;

/** Maximum number of API poll retries (3 seconds total) */
const MAX_API_RETRIES = 15;

/**
 * Configuration options specific to ngrok
 */
export interface NgrokConfig extends TunnelConfig {
  /** ngrok auth token for authenticated sessions */
  authToken?: string;
  /** Region for the tunnel endpoint */
  region?: 'us' | 'eu' | 'ap' | 'au' | 'sa' | 'jp' | 'in';
}

/**
 * ngrok tunnel implementation
 *
 * Creates tunnels using ngrok's HTTP tunneling service.
 * Supports both free and authenticated sessions with various features.
 *
 * @example
 * ```typescript
 * const tunnel = new NgrokTunnel({
 *   port: 3000,
 *   authToken: process.env.NGROK_AUTH_TOKEN,
 *   region: 'us'
 * });
 * const connection = await tunnel.connect();
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // Later...
 * await tunnel.disconnect();
 * ```
 */
export class NgrokTunnel implements Tunnel {
  private process: ChildProcess | null = null;
  private tunnelUrl: string | null = null;
  private isConnected: boolean = false;
  private _authToken?: string;
  private connectionTimeout: number;
  private shutdownTimeout: number;

  constructor(private config: NgrokConfig) {
    this._authToken = config.authToken;
    this.connectionTimeout = DEFAULT_CONNECTION_TIMEOUT;
    this.shutdownTimeout = DEFAULT_SHUTDOWN_TIMEOUT;
  }

  /**
   * Create and start the ngrok tunnel
   *
   * Spawns the ngrok process and polls the local API to get the tunnel URL.
   */
  async connect(): Promise<TunnelConnection> {
    const args = ['http', String(this.config.port)];

    // Add auth token if provided
    if (this._authToken) {
      args.push('--authtoken', this._authToken);
    }

    // Add region if provided
    if (this.config.region) {
      args.push('--region', this.config.region);
    }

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
        proc = spawn('ngrok', args, {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        this.process = proc;
      } catch (error) {
        const spawnError = error as NodeJS.ErrnoException;
        if (spawnError.code === 'ENOENT') {
          reject(
            new TunnelError(
              'ngrok binary not found. Please install ngrok.',
              'BINARY_NOT_FOUND',
              'ngrok',
              spawnError
            )
          );
          return;
        }
        reject(
          new TunnelError(
            `Failed to spawn ngrok: ${spawnError.message}`,
            'PROCESS_ERROR',
            'ngrok',
            spawnError
          )
        );
        return;
      }

      if (!proc) {
        reject(
          new TunnelError(
            'Failed to spawn ngrok process',
            'PROCESS_ERROR',
            'ngrok'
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
            'Connection timeout: ngrok failed to establish tunnel',
            'CONNECTION_TIMEOUT',
            'ngrok'
          )
        );
      }, this.connectionTimeout);

      // Collect stderr for error messages
      if (proc.stderr) {
        proc.stderr.on('data', (data: Buffer) => {
          stderrOutput += data.toString();
        });
      }

      // Handle process errors
      proc.on('error', (error: NodeJS.ErrnoException) => {
        cleanup();
        if (error.code === 'ENOENT') {
          reject(
            new TunnelError(
              'ngrok binary not found. Please install ngrok.',
              'BINARY_NOT_FOUND',
              'ngrok',
              error
            )
          );
        } else {
          reject(
            new TunnelError(
              `ngrok process error: ${error.message}`,
              'PROCESS_ERROR',
              'ngrok',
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

      // Poll the ngrok API to get the tunnel URL
      this.pollNgrokApi(resolve, reject, cleanup, timeoutId!);
    });
  }

  /**
   * Poll the ngrok local API to retrieve the tunnel URL
   *
   * ngrok exposes a local API at http://localhost:4040 that provides
   * information about active tunnels.
   */
  private async pollNgrokApi(
    resolve: (value: TunnelConnection) => void,
    reject: (reason: Error) => void,
    cleanup: () => void,
    timeoutId: NodeJS.Timeout
  ): Promise<void> {
    let retries = 0;

    const poll = async () => {
      if (!this.process) {
        return; // Process died, exit promise already rejected
      }

      try {
        const response = await fetch('http://localhost:4040/api/tunnels');
        if (response.ok) {
          const data = (await response.json()) as {
            tunnels: Array<{ public_url: string; proto: string }>;
          };

          if (!data.tunnels || data.tunnels.length === 0) {
            if (retries >= MAX_API_RETRIES) {
              cleanup();
              reject(
                new TunnelError(
                  'No tunnel found in ngrok API response (empty tunnels array)',
                  'CONNECTION_FAILED',
                  'ngrok'
                )
              );
              return;
            }
            retries++;
            setTimeout(poll, API_RETRY_INTERVAL);
            return;
          }

          // Prefer https tunnel over http
          const httpsTunnel = data.tunnels.find((t) => t.proto === 'https');
          const tunnel = httpsTunnel || data.tunnels[0];

          this.tunnelUrl = tunnel.public_url;
          this.isConnected = true;
          cleanup();
          resolve({
            url: this.tunnelUrl,
            process: this.process,
            connected: true,
          });
        } else {
          retries++;
          if (retries >= MAX_API_RETRIES) {
            cleanup();
            reject(
              new TunnelError(
                'Failed to get tunnel info from ngrok API',
                'CONNECTION_FAILED',
                'ngrok'
              )
            );
            return;
          }
          setTimeout(poll, API_RETRY_INTERVAL);
        }
      } catch {
        retries++;
        if (retries >= MAX_API_RETRIES) {
          cleanup();
          reject(
            new TunnelError(
              'Connection timeout: ngrok API not responding',
              'CONNECTION_TIMEOUT',
              'ngrok'
            )
          );
          return;
        }
        setTimeout(poll, API_RETRY_INTERVAL);
      }
    };

    // Start polling after a brief delay to let ngrok start
    setTimeout(poll, 100);
  }

  /**
   * Create an appropriate error for ngrok exit scenarios
   */
  private createExitError(code: number | null, stderrOutput: string): TunnelError {
    if (stderrOutput.includes('authtoken is invalid') || stderrOutput.includes('expired')) {
      return new TunnelError(
        'ngrok auth token is invalid or expired',
        'AUTH_FAILED',
        'ngrok'
      );
    }

    if (stderrOutput.includes('address already in use')) {
      return new TunnelError(
        'ngrok address already in use (port busy)',
        'CONFIG_ERROR',
        'ngrok'
      );
    }

    if (stderrOutput.includes('simultaneous') || stderrOutput.includes('session')) {
      return new TunnelError(
        'ngrok session limit reached - too many simultaneous sessions',
        'CONFIG_ERROR',
        'ngrok'
      );
    }

    return new TunnelError(
      `ngrok exited with code ${code}: ${stderrOutput}`,
      'CONNECTION_FAILED',
      'ngrok'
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
        'ngrok'
      );
    }
    return this.tunnelUrl;
  }

  /**
   * Gracefully disconnect the ngrok tunnel
   *
   * Sends SIGTERM to the process and waits for graceful shutdown,
   * falling back to SIGKILL if necessary.
   */
  async disconnect(): Promise<void> {
    if (!this.process) {
      return;
    }

    // Capture process reference to avoid TypeScript's nullability issues
    const proc = this.process;

    return new Promise<void>((resolve) => {
      const timeoutId = setTimeout(() => {
        if (this.process) {
          this.process.kill('SIGKILL');
        }
        this.process = null;
        this.tunnelUrl = null;
        this.isConnected = false;
        resolve();
      }, this.shutdownTimeout);

      proc.on('exit', () => {
        clearTimeout(timeoutId);
        this.process = null;
        this.tunnelUrl = null;
        this.isConnected = false;
        resolve();
      });

      proc.kill('SIGTERM');
    });
  }

  /**
   * Check if ngrok binary is available on the system
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where ngrok' : 'which ngrok';
      execSync(cmd, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Set the authentication token for ngrok
   *
   * Can be called before connect() to authenticate the session.
   * Also saves the token to ngrok's config for future use.
   *
   * @param token - The ngrok auth token
   * @throws {TunnelError} If token is empty
   */
  async setAuthToken(token: string): Promise<void> {
    if (!token || token.trim() === '') {
      throw new TunnelError(
        'Invalid auth token: token cannot be empty',
        'AUTH_FAILED',
        'ngrok'
      );
    }

    this._authToken = token;

    // Also configure ngrok with the token for future use
    return new Promise<void>((resolve, reject) => {
      exec(`ngrok config add-authtoken ${token}`, (error) => {
        // Don't reject - the token is still stored for this session
        resolve();
      });
    });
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
 * ngrok tunnel provider instance
 *
 * Use this with the auto-config system or directly to create tunnels.
 *
 * @example
 * ```typescript
 * if (await ngrokProvider.isAvailable()) {
 *   const tunnel = ngrokProvider.create({ port: 3000 });
 *   await tunnel.connect();
 * }
 * ```
 */
export const ngrokProvider: TunnelProvider = {
  name: 'ngrok',

  /**
   * Create a new ngrok tunnel instance
   */
  create(config: TunnelConfig): Tunnel {
    return new NgrokTunnel(config);
  },

  /**
   * Check if ngrok is available on the system
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where ngrok' : 'which ngrok';
      execSync(cmd, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  },
};

export { NgrokTunnel as default };
