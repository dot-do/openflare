/**
 * @openflare/runtime - Runtime Executor Interface
 *
 * Defines the common interface for runtime executors (workerd, miniflare, etc.)
 */

// ============================================================================
// Types
// ============================================================================

/**
 * Resource limits for worker execution
 */
export interface ExecutorLimits {
  /** Memory limit in MB */
  memory?: number;
  /** CPU time limit in milliseconds */
  cpuMs?: number;
  /** Request timeout in milliseconds */
  timeout?: number;
}

/**
 * Configuration for runtime executors
 */
export interface ExecutorConfig {
  /** Host to bind to (default: localhost) */
  host?: string;
  /** Port to bind to (default: 8787) */
  port?: number;
  /** Enable Chrome DevTools inspector */
  enableInspector?: boolean;
  /** Inspector port (default: 9229) */
  inspectorPort?: number;
  /** Log level */
  logLevel?: 'debug' | 'info' | 'warn' | 'error' | 'none';
  /** Compatibility date (YYYY-MM-DD format) */
  compatibilityDate?: string;
  /** Compatibility flags */
  compatibilityFlags?: string[];
  /** Resource limits */
  limits?: ExecutorLimits;
  /** Prefer workerd over miniflare when both available */
  preferWorkerd?: boolean;
  /** Fallback to node:vm when miniflare unavailable */
  fallbackToVm?: boolean;
}

/**
 * Request options for worker execution
 */
export interface ExecuteRequest {
  /** Request URL */
  url: string;
  /** HTTP method */
  method: string;
  /** Request headers */
  headers?: Record<string, string>;
  /** Request body */
  body?: string | ArrayBuffer | ReadableStream;
  /** Bindings to provide to the worker */
  bindings?: WorkerBindings;
}

/**
 * Worker bindings (KV, R2, D1, Durable Objects, etc.)
 */
export interface WorkerBindings {
  /** KV namespace bindings */
  kv?: Array<{
    name: string;
    id?: string;
  }>;
  /** R2 bucket bindings */
  r2?: Array<{
    name: string;
    bucket?: string;
  }>;
  /** D1 database bindings */
  d1?: Array<{
    name: string;
    databaseId?: string;
  }>;
  /** Durable Object bindings */
  durableObjects?: Array<{
    name: string;
    className: string;
    scriptName?: string;
  }>;
  /** Environment variables */
  vars?: Record<string, string>;
  /** Service bindings */
  services?: Array<{
    name: string;
    service: string;
  }>;
}

/**
 * Common interface for runtime executors
 *
 * All executors (miniflare, workerd, etc.) must implement this interface
 * to provide a consistent API for running workers.
 */
export interface RuntimeExecutor {
  /**
   * Configuration for this executor
   */
  readonly config: ExecutorConfig;

  /**
   * Whether the executor is initialized
   */
  readonly isInitialized: boolean;

  /**
   * Initialize the executor
   *
   * Should be called once before executing workers.
   * Idempotent - multiple calls should not cause errors.
   */
  initialize(): Promise<void>;

  /**
   * Execute a worker script and return the response
   *
   * @param script - Worker script code
   * @param request - Request to send to the worker
   * @returns Response from the worker
   */
  execute(script: string, request: ExecuteRequest): Promise<Response>;

  /**
   * Shutdown the executor and clean up resources
   *
   * Should be called when done executing workers.
   * Idempotent - multiple calls should not cause errors.
   */
  shutdown(): Promise<void>;

  /**
   * Check if this executor is available in the current environment
   *
   * @returns true if the executor can be used
   */
  isAvailable(): Promise<boolean>;
}
