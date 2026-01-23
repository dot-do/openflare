/**
 * Abstract base class for tunnel providers
 *
 * Provides common functionality for all tunnel implementations including:
 * - Connection state management
 * - Process lifecycle handling
 * - Timeout management
 * - Graceful shutdown
 * - Health check support
 */

import { spawn, execSync, type ChildProcess } from 'child_process';
import type { Tunnel, TunnelConfig, TunnelConnection } from './types.js';
import { OpenFlareError, type OpenFlareErrorOptions } from '@openflare/errors';

/** Default connection timeout in milliseconds */
export const DEFAULT_CONNECTION_TIMEOUT = 10000;

/** Default shutdown timeout in milliseconds */
export const DEFAULT_SHUTDOWN_TIMEOUT = 5000;

/** Default health check interval in milliseconds */
export const DEFAULT_HEALTH_CHECK_INTERVAL = 30000;

/**
 * Standardized tunnel error types
 */
export class TunnelError extends OpenFlareError {
  /** The tunnel provider (e.g., 'cloudflared', 'ngrok', 'tailscale') */
  public readonly provider: string;

  constructor(
    message: string,
    code: TunnelErrorCode,
    provider: string,
    cause?: Error
  ) {
    // Map code to full error code with TUNNEL_ prefix
    const fullCode = `TUNNEL_${code}` as string;
    super(message, fullCode, {
      cause,
      details: { provider },
    });
    this.name = 'TunnelError';
    this.provider = provider;
  }
}

/**
 * Error codes for tunnel operations
 */
export type TunnelErrorCode =
  | 'BINARY_NOT_FOUND'
  | 'CONNECTION_TIMEOUT'
  | 'CONNECTION_FAILED'
  | 'NOT_CONNECTED'
  | 'AUTH_FAILED'
  | 'CONFIG_ERROR'
  | 'SHUTDOWN_FAILED'
  | 'HEALTH_CHECK_FAILED'
  | 'PROCESS_ERROR';

/**
 * Logger interface for health check logging
 */
export interface TunnelLogger {
  (level: string, message: string, context?: object): void;
}

/** Default maximum backoff interval in milliseconds (60 seconds) */
export const DEFAULT_MAX_BACKOFF = 60000;

/** Default backoff multiplier (doubles each failure) */
export const DEFAULT_BACKOFF_MULTIPLIER = 2;

/** Default health check history size */
export const DEFAULT_HEALTH_HISTORY_SIZE = 100;

/**
 * Health check metrics for observability
 */
export interface HealthCheckMetrics {
  /** Total number of health checks performed */
  totalChecks: number;
  /** Number of successful health checks */
  successCount: number;
  /** Number of failed health checks */
  failureCount: number;
  /** Current consecutive failure count */
  consecutiveFailures: number;
  /** Last health check timestamp (null if never checked) */
  lastCheckTimestamp: number | null;
  /** Duration of the last health check in milliseconds */
  lastCheckDurationMs: number | null;
  /** Average health check duration in milliseconds */
  avgCheckDurationMs: number;
  /** Uptime percentage (0-100) */
  uptimePercentage: number;
}

/**
 * Health check history entry
 */
export interface HealthCheckHistoryEntry {
  /** Timestamp of the health check */
  timestamp: number;
  /** Whether the health check was successful */
  healthy: boolean;
  /** Duration of the health check in milliseconds */
  durationMs: number;
  /** Error message if the health check failed */
  error?: string;
}

/**
 * Exported health status for monitoring systems
 */
export interface HealthStatus {
  /** Current health state (true = healthy, false = unhealthy, null = unknown) */
  healthy: boolean | null;
  /** Whether the tunnel is currently connected */
  connected: boolean;
  /** The tunnel URL (null if not connected) */
  url: string | null;
  /** Provider name (e.g., 'cloudflared', 'ngrok', 'tailscale') */
  provider: string;
  /** Health check metrics */
  metrics: HealthCheckMetrics;
  /** Recent health check history (most recent first) */
  history: HealthCheckHistoryEntry[];
  /** Timestamp when this status was generated */
  timestamp: number;
}

/**
 * Options for the base tunnel class
 */
export interface BaseTunnelOptions {
  /** Connection timeout in milliseconds */
  connectionTimeout?: number;
  /** Shutdown timeout in milliseconds */
  shutdownTimeout?: number;
  /** Enable health check polling */
  enableHealthCheck?: boolean;
  /** Health check interval in milliseconds */
  healthCheckInterval?: number;
  /** Custom logger for health check events */
  logger?: TunnelLogger;
  /** Backoff multiplier for exponential backoff (default: 2) */
  backoffMultiplier?: number;
  /** Maximum backoff interval in milliseconds (default: 60000) */
  maxBackoff?: number;
  /** Enable jitter to prevent thundering herd (default: false) */
  enableJitter?: boolean;
  /** Maximum number of health check history entries to keep (default: 100) */
  healthHistorySize?: number;
}

/**
 * Abstract base class for tunnel implementations
 *
 * Subclasses must implement:
 * - `getBinaryName()`: Returns the name of the tunnel binary
 * - `getSpawnArgs()`: Returns the arguments for spawning the tunnel process
 * - `parseUrlFromOutput()`: Extracts the tunnel URL from process output
 * - `performDisconnect()`: Provider-specific disconnect logic (optional)
 */
export abstract class BaseTunnel implements Tunnel {
  /** The spawned tunnel process */
  protected process: ChildProcess | null = null;

  /** The public tunnel URL once connected */
  protected tunnelUrl: string | null = null;

  /** Whether the tunnel is currently connected */
  protected isConnected: boolean = false;

  /** Connection timeout in milliseconds */
  protected connectionTimeout: number;

  /** Shutdown timeout in milliseconds */
  protected shutdownTimeout: number;

  /** Health check timeout ID (using setTimeout for dynamic backoff) */
  protected healthCheckTimeoutId: NodeJS.Timeout | null = null;

  /** Whether health check is enabled */
  protected healthCheckEnabled: boolean;

  /** Health check base interval in milliseconds */
  protected healthCheckInterval: number;

  /** Last health check timestamp */
  protected lastHealthCheck: number | null = null;

  /** Consecutive health check failure count */
  protected consecutiveFailures: number = 0;

  /** Current health state (true = healthy, false = unhealthy, null = unknown) */
  protected healthState: boolean | null = null;

  /** Logger for health check events */
  protected logger: TunnelLogger;

  /** Callback for log events (used by subclasses for testing) */
  protected onLogCallback: ((level: string, message: string, context?: object) => void) | null = null;

  /** Backoff multiplier for exponential backoff */
  protected backoffMultiplier: number;

  /** Maximum backoff interval in milliseconds */
  protected maxBackoff: number;

  /** Whether jitter is enabled */
  protected enableJitter: boolean;

  /** Maximum number of health check history entries to keep */
  protected healthHistorySize: number;

  // Health check metrics counters
  /** Total number of health checks performed */
  protected totalHealthChecks: number = 0;
  /** Number of successful health checks */
  protected successfulHealthChecks: number = 0;
  /** Number of failed health checks */
  protected failedHealthChecks: number = 0;
  /** Last health check duration in milliseconds */
  protected lastHealthCheckDurationMs: number | null = null;
  /** Total duration of all health checks for calculating average */
  protected totalHealthCheckDurationMs: number = 0;
  /** Health check history (most recent first) */
  protected healthHistory: HealthCheckHistoryEntry[] = [];

  constructor(
    protected readonly config: TunnelConfig,
    options: BaseTunnelOptions = {}
  ) {
    this.connectionTimeout = options.connectionTimeout ?? DEFAULT_CONNECTION_TIMEOUT;
    this.shutdownTimeout = options.shutdownTimeout ?? DEFAULT_SHUTDOWN_TIMEOUT;
    this.healthCheckEnabled = options.enableHealthCheck ?? false;
    this.healthCheckInterval = options.healthCheckInterval ?? DEFAULT_HEALTH_CHECK_INTERVAL;
    this.logger = options.logger ?? this.defaultLogger.bind(this);
    this.backoffMultiplier = options.backoffMultiplier ?? DEFAULT_BACKOFF_MULTIPLIER;
    this.maxBackoff = options.maxBackoff ?? DEFAULT_MAX_BACKOFF;
    this.enableJitter = options.enableJitter ?? false;
    this.healthHistorySize = options.healthHistorySize ?? DEFAULT_HEALTH_HISTORY_SIZE;
  }

  /**
   * Default logger that outputs structured JSON to console
   */
  protected defaultLogger(level: string, message: string, context?: object): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'openflare-tunnel',
      provider: this.getBinaryName(),
      message,
      ...context,
    };
    console.log(JSON.stringify(entry));
  }

  /**
   * Log a message using the configured logger and callback
   */
  protected log(level: string, message: string, context?: object): void {
    this.logger(level, message, context);
    if (this.onLogCallback) {
      this.onLogCallback(level, message, context);
    }
  }

  /**
   * Get the name of the tunnel binary (e.g., 'cloudflared', 'ngrok', 'tailscale')
   */
  protected abstract getBinaryName(): string;

  /**
   * Get the command-line arguments for spawning the tunnel process
   */
  protected abstract getSpawnArgs(): string[];

  /**
   * Extract the tunnel URL from process output
   * @param output - The stdout or stderr output from the process
   * @returns The extracted URL or null if not found
   */
  protected abstract parseUrlFromOutput(output: string): string | null;

  /**
   * Optional provider-specific disconnect logic
   * Called before process termination
   */
  protected async performDisconnect(): Promise<void> {
    // Default: no-op, subclasses can override
  }

  /**
   * Optional provider-specific health check logic
   * @returns true if healthy, false otherwise
   */
  protected async performHealthCheck(): Promise<boolean> {
    // Default: check if process is still running
    return this.process !== null && this.isConnected;
  }

  /**
   * Create and start the tunnel connection
   */
  async connect(): Promise<TunnelConnection> {
    const binaryName = this.getBinaryName();
    const args = this.getSpawnArgs();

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
        proc = spawn(binaryName, args, {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        this.process = proc;
      } catch (error) {
        const spawnError = error as NodeJS.ErrnoException;
        if (spawnError.code === 'ENOENT') {
          reject(
            new TunnelError(
              `${binaryName} binary not found. Please install ${binaryName}.`,
              'BINARY_NOT_FOUND',
              binaryName,
              spawnError
            )
          );
          return;
        }
        reject(
          new TunnelError(
            `Failed to spawn ${binaryName}: ${spawnError.message}`,
            'PROCESS_ERROR',
            binaryName,
            spawnError
          )
        );
        return;
      }

      if (!proc) {
        reject(
          new TunnelError(
            `Failed to spawn ${binaryName} process`,
            'PROCESS_ERROR',
            binaryName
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
            `Connection timeout: ${binaryName} failed to establish tunnel`,
            'CONNECTION_TIMEOUT',
            binaryName
          )
        );
      }, this.connectionTimeout);

      // Handle output to extract URL
      const handleOutput = (data: Buffer) => {
        const output = data.toString();
        const url = this.parseUrlFromOutput(output);
        if (url && !this.tunnelUrl) {
          this.tunnelUrl = url;
          this.isConnected = true;
          cleanup();

          // Start health check if enabled
          if (this.healthCheckEnabled) {
            this.startHealthCheck();
          }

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
              `${binaryName} binary not found. Please install ${binaryName}.`,
              'BINARY_NOT_FOUND',
              binaryName,
              error
            )
          );
        } else {
          reject(
            new TunnelError(
              `${binaryName} process error: ${error.message}`,
              'PROCESS_ERROR',
              binaryName,
              error
            )
          );
        }
      });

      // Handle process exit
      proc.on('exit', (code, signal) => {
        if (!this.isConnected && code !== 0) {
          cleanup();
          reject(
            this.createExitError(code, stderrOutput)
          );
        }
      });
    });
  }

  /**
   * Create an appropriate error for process exit
   * Subclasses can override to provide provider-specific error messages
   */
  protected createExitError(code: number | null, stderrOutput: string): TunnelError {
    return new TunnelError(
      `${this.getBinaryName()} exited with code ${code}: ${stderrOutput}`,
      'CONNECTION_FAILED',
      this.getBinaryName()
    );
  }

  /**
   * Get the public URL of the tunnel
   */
  async getUrl(): Promise<string> {
    if (!this.isConnected || !this.tunnelUrl) {
      throw new TunnelError(
        'Tunnel is not connected. Call connect() first.',
        'NOT_CONNECTED',
        this.getBinaryName()
      );
    }
    return this.tunnelUrl;
  }

  /**
   * Gracefully disconnect the tunnel
   */
  async disconnect(): Promise<void> {
    // Stop health check
    this.stopHealthCheck();

    // Run provider-specific disconnect logic
    await this.performDisconnect();

    if (!this.process) {
      this.tunnelUrl = null;
      this.isConnected = false;
      return;
    }

    return new Promise<void>((resolve) => {
      const timeoutId = setTimeout(() => {
        // Force kill if graceful shutdown fails
        if (this.process) {
          this.process.kill('SIGKILL');
        }
        this.process = null;
        this.tunnelUrl = null;
        this.isConnected = false;
        resolve();
      }, this.shutdownTimeout);

      this.process!.on('exit', () => {
        clearTimeout(timeoutId);
        this.process = null;
        this.tunnelUrl = null;
        this.isConnected = false;
        resolve();
      });

      this.process!.kill('SIGTERM');
    });
  }

  /**
   * Check if the tunnel binary is available on the system
   */
  async isAvailable(): Promise<boolean> {
    try {
      const binaryName = this.getBinaryName();
      const cmd = process.platform === 'win32' ? `where ${binaryName}` : `which ${binaryName}`;
      execSync(cmd, { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the log context for health check events
   */
  protected getHealthCheckContext(additionalContext?: object): object {
    return {
      url: this.tunnelUrl,
      provider: this.getBinaryName(),
      timestamp: Date.now(),
      consecutiveFailures: this.consecutiveFailures,
      ...additionalContext,
    };
  }

  /**
   * Handle health state transition logging
   */
  protected handleHealthStateTransition(newState: boolean, errorMessage?: string): void {
    const previousState = this.healthState;

    if (previousState === newState) {
      return; // No transition
    }

    this.healthState = newState;

    if (newState && previousState === false) {
      // Transition from unhealthy to healthy
      this.log('info', 'Health check recovered: tunnel is now healthy', this.getHealthCheckContext());
    } else if (!newState && (previousState === true || previousState === null)) {
      // Transition from healthy/unknown to unhealthy
      const context = errorMessage ? this.getHealthCheckContext({ error: errorMessage }) : this.getHealthCheckContext();
      this.log('error', `Health check transition: tunnel is now unhealthy${errorMessage ? ` - ${errorMessage}` : ''}`, context);
    } else if (newState && previousState === null) {
      // Initial healthy state
      this.log('info', 'Health check: tunnel is healthy', this.getHealthCheckContext());
    }
  }

  /**
   * Calculate the next health check delay with exponential backoff
   * Formula: baseInterval * multiplier^failureCount (capped at maxBackoff)
   * With optional jitter to prevent thundering herd
   */
  protected calculateBackoffDelay(): number {
    if (this.consecutiveFailures === 0) {
      // No failures, use base interval (no jitter for initial check)
      return this.healthCheckInterval;
    }

    // Exponential backoff: baseInterval * multiplier^failureCount
    const exponentialDelay = this.healthCheckInterval * Math.pow(this.backoffMultiplier, this.consecutiveFailures);

    // Cap at maximum backoff first
    let delay = Math.min(exponentialDelay, this.maxBackoff);

    // Add jitter if enabled (up to 1% variation)
    // Only applies during backoff to help prevent thundering herd
    if (this.enableJitter) {
      const jitterRange = delay * 0.01;
      const jitter = (Math.random() - 0.5) * 2 * jitterRange; // -1% to +1%
      delay = delay + jitter;
    }

    return delay;
  }

  /**
   * Schedule the next health check with appropriate backoff delay
   */
  protected scheduleNextHealthCheck(): void {
    if (this.healthCheckTimeoutId) {
      clearTimeout(this.healthCheckTimeoutId);
    }

    const delay = this.calculateBackoffDelay();

    this.healthCheckTimeoutId = setTimeout(async () => {
      await this.runHealthCheck();
      // Schedule next check
      this.scheduleNextHealthCheck();
    }, delay);
  }

  /**
   * Add a health check result to history
   */
  protected addToHealthHistory(entry: HealthCheckHistoryEntry): void {
    // Add to front of array (most recent first)
    this.healthHistory.unshift(entry);

    // Trim to max size
    if (this.healthHistory.length > this.healthHistorySize) {
      this.healthHistory = this.healthHistory.slice(0, this.healthHistorySize);
    }
  }

  /**
   * Run a single health check and update state
   */
  protected async runHealthCheck(): Promise<void> {
    const startTime = Date.now();
    let durationMs: number;
    let errorMessage: string | undefined;

    try {
      const healthy = await this.performHealthCheck();
      durationMs = Date.now() - startTime;
      this.lastHealthCheck = Date.now();
      this.lastHealthCheckDurationMs = durationMs;
      this.totalHealthCheckDurationMs += durationMs;
      this.totalHealthChecks++;

      if (healthy) {
        this.successfulHealthChecks++;
        // Add to history
        this.addToHealthHistory({
          timestamp: this.lastHealthCheck,
          healthy: true,
          durationMs,
        });
        // Handle transition first (before resetting counter so we can log it)
        this.handleHealthStateTransition(true);
        // Reset consecutive failures on success
        if (this.consecutiveFailures > 0) {
          this.consecutiveFailures = 0;
        }
      } else {
        // Health check returned false (unhealthy)
        this.failedHealthChecks++;
        this.consecutiveFailures++;
        errorMessage = 'health check returned unhealthy';
        // Add to history
        this.addToHealthHistory({
          timestamp: this.lastHealthCheck,
          healthy: false,
          durationMs,
          error: errorMessage,
        });
        this.handleHealthStateTransition(false, errorMessage);
        this.log('error', `Health check failed: tunnel unhealthy (${this.consecutiveFailures} consecutive failure${this.consecutiveFailures > 1 ? 's' : ''})`, this.getHealthCheckContext());
      }
    } catch (error) {
      durationMs = Date.now() - startTime;
      this.lastHealthCheck = Date.now();
      this.lastHealthCheckDurationMs = durationMs;
      this.totalHealthCheckDurationMs += durationMs;
      this.totalHealthChecks++;
      this.failedHealthChecks++;
      // Health check threw an error
      this.consecutiveFailures++;
      errorMessage = error instanceof Error ? error.message : String(error);
      // Add to history
      this.addToHealthHistory({
        timestamp: this.lastHealthCheck,
        healthy: false,
        durationMs,
        error: errorMessage,
      });
      this.handleHealthStateTransition(false, errorMessage);
      this.log('error', `Health check error: ${errorMessage} (${this.consecutiveFailures} consecutive failure${this.consecutiveFailures > 1 ? 's' : ''})`, this.getHealthCheckContext({ error: errorMessage }));
    }
  }

  /**
   * Start health check polling with exponential backoff
   */
  protected startHealthCheck(): void {
    if (this.healthCheckTimeoutId) {
      return; // Already running
    }

    // Reset failure count when starting fresh
    this.consecutiveFailures = 0;

    // Schedule first health check
    this.scheduleNextHealthCheck();
  }

  /**
   * Stop health check polling
   */
  protected stopHealthCheck(): void {
    if (this.healthCheckTimeoutId) {
      clearTimeout(this.healthCheckTimeoutId);
      this.healthCheckTimeoutId = null;
    }
  }

  /**
   * Get the current connection state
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

  /**
   * Get health check metrics for observability
   * @returns Current health check metrics
   */
  getHealthMetrics(): HealthCheckMetrics {
    const avgDuration = this.totalHealthChecks > 0
      ? this.totalHealthCheckDurationMs / this.totalHealthChecks
      : 0;

    const uptimePercentage = this.totalHealthChecks > 0
      ? (this.successfulHealthChecks / this.totalHealthChecks) * 100
      : 0;

    return {
      totalChecks: this.totalHealthChecks,
      successCount: this.successfulHealthChecks,
      failureCount: this.failedHealthChecks,
      consecutiveFailures: this.consecutiveFailures,
      lastCheckTimestamp: this.lastHealthCheck,
      lastCheckDurationMs: this.lastHealthCheckDurationMs,
      avgCheckDurationMs: avgDuration,
      uptimePercentage,
    };
  }

  /**
   * Get health check history
   * @param limit - Maximum number of entries to return (default: all)
   * @returns Array of health check history entries (most recent first)
   */
  getHealthHistory(limit?: number): HealthCheckHistoryEntry[] {
    if (limit !== undefined && limit > 0) {
      return this.healthHistory.slice(0, limit);
    }
    return [...this.healthHistory];
  }

  /**
   * Get comprehensive health status for monitoring systems
   * @returns Current health status including metrics and history
   */
  getHealthStatus(): HealthStatus {
    return {
      healthy: this.healthState,
      connected: this.isConnected,
      url: this.tunnelUrl,
      provider: this.getBinaryName(),
      metrics: this.getHealthMetrics(),
      history: this.getHealthHistory(10), // Include last 10 entries
      timestamp: Date.now(),
    };
  }

  /**
   * Reset health check metrics and history
   * Useful for testing or when restarting health monitoring
   */
  resetHealthMetrics(): void {
    this.totalHealthChecks = 0;
    this.successfulHealthChecks = 0;
    this.failedHealthChecks = 0;
    this.lastHealthCheckDurationMs = null;
    this.totalHealthCheckDurationMs = 0;
    this.healthHistory = [];
    this.consecutiveFailures = 0;
    this.healthState = null;
    this.lastHealthCheck = null;
  }
}
