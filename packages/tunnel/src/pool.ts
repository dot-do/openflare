/**
 * Connection pool for tunnel reuse
 *
 * Provides connection pooling and management for tunnel connections,
 * enabling efficient reuse of established tunnels and automatic
 * reconnection on failure.
 */

import type { Tunnel, TunnelConfig, TunnelConnection, TunnelProvider } from './types.js';
import { TunnelError } from './base.js';

/** Default maximum number of connections in the pool */
const DEFAULT_MAX_CONNECTIONS = 5;

/** Default idle timeout before recycling a connection (30 seconds) */
const DEFAULT_IDLE_TIMEOUT = 30000;

/** Default health check interval (30 seconds) */
const DEFAULT_HEALTH_CHECK_INTERVAL = 30000;

/**
 * Configuration options for the connection pool
 */
export interface PoolConfig {
  /** Maximum number of connections in the pool */
  maxConnections?: number;

  /** Idle timeout in milliseconds before recycling a connection */
  idleTimeout?: number;

  /** Whether to enable health check polling */
  enableHealthCheck?: boolean;

  /** Health check interval in milliseconds */
  healthCheckInterval?: number;

  /** Whether to automatically reconnect on failure */
  autoReconnect?: boolean;

  /** Maximum number of reconnection attempts */
  maxReconnectAttempts?: number;

  /** Delay between reconnection attempts in milliseconds */
  reconnectDelay?: number;
}

/**
 * Internal representation of a pooled connection
 */
interface PooledConnection {
  /** The underlying tunnel instance */
  tunnel: Tunnel;

  /** The active connection (if connected) */
  connection: TunnelConnection | null;

  /** Configuration used to create this tunnel */
  config: TunnelConfig;

  /** Whether this connection is currently in use */
  inUse: boolean;

  /** Timestamp of last activity */
  lastActivity: number;

  /** Number of times this connection has been used */
  useCount: number;

  /** Unique identifier for this connection */
  id: string;
}

/**
 * Connection pool statistics
 */
export interface PoolStats {
  /** Total number of connections in the pool */
  totalConnections: number;

  /** Number of active (in-use) connections */
  activeConnections: number;

  /** Number of idle connections */
  idleConnections: number;

  /** Total number of connection requests served */
  totalRequests: number;

  /** Number of connections reused (cache hits) */
  connectionsReused: number;

  /** Number of new connections created */
  connectionsCreated: number;

  /** Number of connections recycled due to idle timeout */
  connectionsRecycled: number;

  /** Number of failed reconnection attempts */
  reconnectionFailures: number;
}

/**
 * Connection pool for efficient tunnel management
 *
 * Provides connection pooling, reuse, and automatic health management
 * for tunnel connections.
 *
 * @example
 * ```typescript
 * const pool = new TunnelPool(cloudflaredProvider, {
 *   maxConnections: 3,
 *   enableHealthCheck: true,
 * });
 *
 * // Acquire a connection
 * const { tunnel, connection } = await pool.acquire({ port: 8080 });
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // When done, release it back to the pool
 * await pool.release(tunnel);
 *
 * // Shutdown all connections
 * await pool.shutdown();
 * ```
 */
export class TunnelPool {
  private connections: Map<string, PooledConnection> = new Map();
  private provider: TunnelProvider;
  private config: Required<PoolConfig>;
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private stats: PoolStats;
  private connectionIdCounter = 0;

  constructor(provider: TunnelProvider, config: PoolConfig = {}) {
    this.provider = provider;
    this.config = {
      maxConnections: config.maxConnections ?? DEFAULT_MAX_CONNECTIONS,
      idleTimeout: config.idleTimeout ?? DEFAULT_IDLE_TIMEOUT,
      enableHealthCheck: config.enableHealthCheck ?? false,
      healthCheckInterval: config.healthCheckInterval ?? DEFAULT_HEALTH_CHECK_INTERVAL,
      autoReconnect: config.autoReconnect ?? true,
      maxReconnectAttempts: config.maxReconnectAttempts ?? 3,
      reconnectDelay: config.reconnectDelay ?? 1000,
    };

    this.stats = {
      totalConnections: 0,
      activeConnections: 0,
      idleConnections: 0,
      totalRequests: 0,
      connectionsReused: 0,
      connectionsCreated: 0,
      connectionsRecycled: 0,
      reconnectionFailures: 0,
    };

    if (this.config.enableHealthCheck) {
      this.startHealthCheck();
    }
  }

  /**
   * Acquire a connection from the pool
   *
   * Returns an existing idle connection if available, or creates a new one.
   * The connection is marked as in-use until released.
   *
   * @param config - Tunnel configuration
   * @returns The tunnel and its connection details
   * @throws {TunnelError} If unable to acquire a connection
   */
  async acquire(config: TunnelConfig): Promise<{ tunnel: Tunnel; connection: TunnelConnection }> {
    this.stats.totalRequests++;

    // Look for an existing idle connection with matching config
    const configKey = this.getConfigKey(config);
    for (const pooled of this.connections.values()) {
      if (!pooled.inUse && this.getConfigKey(pooled.config) === configKey && pooled.connection) {
        pooled.inUse = true;
        pooled.lastActivity = Date.now();
        pooled.useCount++;
        this.stats.connectionsReused++;
        this.updateStats();
        return { tunnel: pooled.tunnel, connection: pooled.connection };
      }
    }

    // Check if we can create a new connection
    if (this.connections.size >= this.config.maxConnections) {
      // Try to recycle an idle connection
      const recycled = this.recycleOldestIdle();
      if (!recycled) {
        throw new TunnelError(
          `Connection pool exhausted (max: ${this.config.maxConnections})`,
          'CONNECTION_FAILED',
          this.provider.name
        );
      }
    }

    // Create a new connection
    const tunnel = this.provider.create(config);
    const connection = await tunnel.connect();

    const id = `${this.provider.name}-${++this.connectionIdCounter}`;
    const pooled: PooledConnection = {
      tunnel,
      connection,
      config,
      inUse: true,
      lastActivity: Date.now(),
      useCount: 1,
      id,
    };

    this.connections.set(id, pooled);
    this.stats.connectionsCreated++;
    this.updateStats();

    return { tunnel, connection };
  }

  /**
   * Release a connection back to the pool
   *
   * Marks the connection as idle and available for reuse.
   *
   * @param tunnel - The tunnel to release
   */
  async release(tunnel: Tunnel): Promise<void> {
    for (const pooled of this.connections.values()) {
      if (pooled.tunnel === tunnel) {
        pooled.inUse = false;
        pooled.lastActivity = Date.now();
        this.updateStats();
        return;
      }
    }
  }

  /**
   * Remove and disconnect a specific tunnel from the pool
   *
   * @param tunnel - The tunnel to remove
   */
  async remove(tunnel: Tunnel): Promise<void> {
    for (const [id, pooled] of this.connections.entries()) {
      if (pooled.tunnel === tunnel) {
        await pooled.tunnel.disconnect();
        this.connections.delete(id);
        this.updateStats();
        return;
      }
    }
  }

  /**
   * Shutdown all connections in the pool
   *
   * Disconnects all tunnels and clears the pool.
   */
  async shutdown(): Promise<void> {
    this.stopHealthCheck();

    const disconnectPromises = Array.from(this.connections.values()).map(
      async (pooled) => {
        try {
          await pooled.tunnel.disconnect();
        } catch {
          // Ignore disconnect errors during shutdown
        }
      }
    );

    await Promise.all(disconnectPromises);
    this.connections.clear();
    this.updateStats();
  }

  /**
   * Get current pool statistics
   */
  getStats(): PoolStats {
    return { ...this.stats };
  }

  /**
   * Get the number of connections currently in the pool
   */
  get size(): number {
    return this.connections.size;
  }

  /**
   * Generate a configuration key for connection matching
   */
  private getConfigKey(config: TunnelConfig): string {
    return `${config.port}:${config.hostname ?? 'localhost'}:${config.protocol ?? 'http'}`;
  }

  /**
   * Update pool statistics
   */
  private updateStats(): void {
    this.stats.totalConnections = this.connections.size;
    this.stats.activeConnections = Array.from(this.connections.values()).filter(
      (c) => c.inUse
    ).length;
    this.stats.idleConnections = this.stats.totalConnections - this.stats.activeConnections;
  }

  /**
   * Recycle the oldest idle connection
   */
  private recycleOldestIdle(): boolean {
    let oldest: PooledConnection | null = null;
    let oldestId: string | null = null;

    for (const [id, pooled] of this.connections.entries()) {
      if (!pooled.inUse) {
        if (!oldest || pooled.lastActivity < oldest.lastActivity) {
          oldest = pooled;
          oldestId = id;
        }
      }
    }

    if (oldest && oldestId) {
      // Disconnect asynchronously (don't wait)
      oldest.tunnel.disconnect().catch(() => {});
      this.connections.delete(oldestId);
      this.stats.connectionsRecycled++;
      return true;
    }

    return false;
  }

  /**
   * Start health check polling
   */
  private startHealthCheck(): void {
    if (this.healthCheckInterval) {
      return;
    }

    this.healthCheckInterval = setInterval(async () => {
      await this.performHealthCheck();
    }, this.config.healthCheckInterval);
  }

  /**
   * Stop health check polling
   */
  private stopHealthCheck(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  /**
   * Perform health check on all connections
   */
  private async performHealthCheck(): Promise<void> {
    const now = Date.now();

    for (const [id, pooled] of this.connections.entries()) {
      // Check for idle timeout
      if (
        !pooled.inUse &&
        now - pooled.lastActivity > this.config.idleTimeout
      ) {
        await pooled.tunnel.disconnect().catch(() => {});
        this.connections.delete(id);
        this.stats.connectionsRecycled++;
        continue;
      }

      // Check if connection is still valid
      if (pooled.connection && !pooled.connection.connected) {
        if (this.config.autoReconnect && !pooled.inUse) {
          await this.attemptReconnect(pooled);
        } else {
          await pooled.tunnel.disconnect().catch(() => {});
          this.connections.delete(id);
        }
      }
    }

    this.updateStats();
  }

  /**
   * Attempt to reconnect a failed connection
   */
  private async attemptReconnect(pooled: PooledConnection): Promise<boolean> {
    for (let attempt = 0; attempt < this.config.maxReconnectAttempts; attempt++) {
      try {
        // Disconnect first
        await pooled.tunnel.disconnect().catch(() => {});

        // Create a new tunnel
        pooled.tunnel = this.provider.create(pooled.config);
        pooled.connection = await pooled.tunnel.connect();
        pooled.lastActivity = Date.now();
        return true;
      } catch {
        this.stats.reconnectionFailures++;
        if (attempt < this.config.maxReconnectAttempts - 1) {
          await new Promise((resolve) =>
            setTimeout(resolve, this.config.reconnectDelay)
          );
        }
      }
    }

    return false;
  }
}

/**
 * Create a simple managed tunnel with automatic reconnection
 *
 * Provides a wrapper around a single tunnel with automatic health
 * monitoring and reconnection capabilities.
 *
 * @example
 * ```typescript
 * const managed = createManagedTunnel(cloudflaredProvider, { port: 8080 });
 * const connection = await managed.connect();
 *
 * // The tunnel will automatically reconnect if it disconnects
 * console.log(`Tunnel URL: ${connection.url}`);
 *
 * // Cleanup
 * await managed.disconnect();
 * ```
 */
export function createManagedTunnel(
  provider: TunnelProvider,
  config: TunnelConfig,
  options: {
    healthCheckInterval?: number;
    autoReconnect?: boolean;
    onReconnect?: (connection: TunnelConnection) => void;
    onError?: (error: Error) => void;
  } = {}
): Tunnel & { getConnection(): TunnelConnection | null } {
  let tunnel: Tunnel | null = null;
  let connection: TunnelConnection | null = null;
  let healthCheckIntervalId: NodeJS.Timeout | null = null;
  let isConnecting = false;

  const healthCheckInterval = options.healthCheckInterval ?? DEFAULT_HEALTH_CHECK_INTERVAL;
  const autoReconnect = options.autoReconnect ?? true;

  const reconnect = async () => {
    if (isConnecting) return;
    isConnecting = true;

    try {
      if (tunnel) {
        await tunnel.disconnect().catch(() => {});
      }
      tunnel = provider.create(config);
      connection = await tunnel.connect();
      options.onReconnect?.(connection);
    } catch (error) {
      options.onError?.(error as Error);
    } finally {
      isConnecting = false;
    }
  };

  const startHealthCheck = () => {
    if (healthCheckIntervalId) return;
    healthCheckIntervalId = setInterval(async () => {
      if (connection && !connection.connected && autoReconnect) {
        await reconnect();
      }
    }, healthCheckInterval);
  };

  const stopHealthCheck = () => {
    if (healthCheckIntervalId) {
      clearInterval(healthCheckIntervalId);
      healthCheckIntervalId = null;
    }
  };

  return {
    async connect() {
      tunnel = provider.create(config);
      connection = await tunnel.connect();
      startHealthCheck();
      return connection;
    },

    async getUrl() {
      if (!tunnel || !connection) {
        throw new TunnelError(
          'Tunnel is not connected. Call connect() first.',
          'NOT_CONNECTED',
          provider.name
        );
      }
      return connection.url;
    },

    async disconnect() {
      stopHealthCheck();
      if (tunnel) {
        await tunnel.disconnect();
        tunnel = null;
        connection = null;
      }
    },

    async isAvailable() {
      return provider.isAvailable();
    },

    getConnection() {
      return connection;
    },
  };
}
