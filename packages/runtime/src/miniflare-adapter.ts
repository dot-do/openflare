/**
 * @openflare/runtime - MiniflareAdapter
 *
 * Adapter for running workers using Miniflare with automatic workerd detection.
 * This adapter implements the RuntimeExecutor interface and uses shared detection
 * utilities from runtime-detection.ts.
 */

import type {
  RuntimeExecutor,
  ExecutorConfig,
  ExecuteRequest,
  WorkerBindings,
} from './executor.js';

import {
  isWorkerdAvailable,
  isMiniflareAvailable,
} from './runtime-detection.js';

// ============================================================================
// Types
// ============================================================================

interface MiniflareInstance {
  dispatchFetch(
    input: string | Request,
    init?: RequestInit
  ): Promise<Response>;
  dispose(): Promise<void>;
  setOptions(options: any): Promise<void>;
}

// ============================================================================
// MiniflareAdapter
// ============================================================================

/**
 * Runtime executor using Miniflare
 *
 * Features:
 * - Automatic workerd detection
 * - Fallback to miniflare runtime
 * - Support for KV, R2, D1, Durable Objects
 * - Configuration options for limits and compatibility
 */
export class MiniflareAdapter implements RuntimeExecutor {
  readonly config: ExecutorConfig;
  private _initialized: boolean = false;
  private _miniflare: MiniflareInstance | null = null;
  private _usingWorkerd: boolean = false;
  private _usingFallback: boolean = false;
  private _currentScript: string | null = null;

  constructor(config: ExecutorConfig = {}) {
    this.config = {
      host: 'localhost',
      port: 8787,
      enableInspector: false,
      inspectorPort: 9229,
      logLevel: 'info',
      compatibilityDate: '2024-01-01',
      compatibilityFlags: [],
      limits: {},
      preferWorkerd: false,
      fallbackToVm: false,
      ...config,
    };
  }

  /**
   * Whether the adapter is initialized
   */
  get isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Whether workerd is being used
   */
  get usingWorkerd(): boolean {
    return this._usingWorkerd;
  }

  /**
   * Whether fallback VM is being used
   */
  get usingFallback(): boolean {
    return this._usingFallback;
  }

  /**
   * Check if miniflare is available
   *
   * Uses the shared detection utility from runtime-detection.ts.
   * This ensures consistent detection behavior across the codebase.
   */
  static async isAvailable(): Promise<boolean> {
    return isMiniflareAvailable();
  }

  /**
   * Detect if workerd is available
   *
   * Uses the shared detection utility from runtime-detection.ts.
   * This ensures consistent detection behavior across the codebase.
   */
  static async detectWorkerd(): Promise<boolean> {
    return isWorkerdAvailable();
  }

  /**
   * Check if this executor is available
   */
  async isAvailable(): Promise<boolean> {
    return MiniflareAdapter.isAvailable();
  }

  /**
   * Initialize the adapter
   */
  async initialize(): Promise<void> {
    if (this._initialized) {
      return;
    }

    // Check if miniflare is available
    const miniflareAvailable = await MiniflareAdapter.isAvailable();
    const workerdAvailable = await MiniflareAdapter.detectWorkerd();

    // Determine which runtime to use
    if (this.config.preferWorkerd && workerdAvailable) {
      this._usingWorkerd = true;
      if (this.config.logLevel !== 'none') {
        console.log(JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'info',
          service: 'openflare-runtime',
          message: 'Using workerd runtime',
        }));
      }
    } else if (miniflareAvailable) {
      this._usingWorkerd = false;
      if (this.config.logLevel !== 'none') {
        console.log(JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'info',
          service: 'openflare-runtime',
          message: 'Using miniflare runtime',
        }));
      }
    } else if (this.config.fallbackToVm) {
      this._usingFallback = true;
      if (this.config.logLevel === 'warn' || this.config.logLevel === 'info') {
        console.log(JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'warn',
          service: 'openflare-runtime',
          message: 'Using fallback VM runtime (limited functionality)',
        }));
      }
    } else {
      throw new Error('miniflare is not available. Install with: npm install miniflare');
    }

    this._initialized = true;
  }

  /**
   * Execute a worker script
   */
  async execute(script: string, request: ExecuteRequest): Promise<Response> {
    if (!this._initialized) {
      throw new Error('Adapter not initialized. Call initialize() first.');
    }

    // Validate script
    if (!script || script.trim().length === 0) {
      throw new Error('Script cannot be empty');
    }

    // Basic syntax validation (check for common errors without running code)
    // We skip new Function() because it doesn't support ES6 modules
    const hasBalancedBraces = (script.match(/{/g) || []).length === (script.match(/}/g) || []).length;
    if (!hasBalancedBraces) {
      throw new Error('Script syntax error: Unbalanced braces');
    }

    // Check for export default
    if (!script.includes('export default')) {
      throw new Error('Script must have an export default');
    }

    // Handle fallback VM mode
    if (this._usingFallback) {
      return this.executeInVm(script, request);
    }

    // Create or update miniflare instance if script changed
    if (this._currentScript !== script || !this._miniflare) {
      await this.createMiniflare(script, request.bindings);
      this._currentScript = script;
    }

    // Create Request object
    const url = new URL(request.url);
    const reqInit: RequestInit = {
      method: request.method,
      headers: request.headers,
      body: request.body as any,
    };

    // Add timeout if specified
    const timeout = this.config.limits?.timeout;
    if (timeout) {
      return Promise.race([
        this._miniflare!.dispatchFetch(url.toString(), reqInit),
        new Promise<Response>((_, reject) => {
          setTimeout(() => reject(new Error('Request timeout exceeded')), timeout);
        }),
      ]);
    }

    return this._miniflare!.dispatchFetch(url.toString(), reqInit);
  }

  /**
   * Create a Miniflare instance with the given script and bindings
   */
  private async createMiniflare(script: string, bindings?: WorkerBindings): Promise<void> {
    // Dispose existing instance
    if (this._miniflare) {
      await this._miniflare.dispose();
      this._miniflare = null;
    }

    // Import Miniflare
    let Miniflare: any;
    try {
      const miniflareModule = await import('miniflare');
      Miniflare = miniflareModule.Miniflare;

      if (!Miniflare) {
        throw new Error('Miniflare export not found');
      }
    } catch (error) {
      throw new Error(`Failed to import miniflare: ${(error as Error).message}`);
    }

    // Build options
    const options: any = {
      script,
      compatibilityDate: this.config.compatibilityDate,
      compatibilityFlags: this.config.compatibilityFlags,
      host: this.config.host,
      port: this.config.port,
      inspectorPort: this.config.enableInspector ? this.config.inspectorPort : undefined,
      log: this.getLogLevel(),
    };

    // Add bindings
    if (bindings) {
      // KV namespaces
      if (bindings.kv && bindings.kv.length > 0) {
        const kvNamespaces: Record<string, string> = {};
        for (const kv of bindings.kv) {
          kvNamespaces[kv.name] = kv.id || kv.name;
        }
        options.kvNamespaces = kvNamespaces;
      }

      // R2 buckets
      if (bindings.r2 && bindings.r2.length > 0) {
        const r2Buckets: string[] = [];
        for (const r2 of bindings.r2) {
          r2Buckets.push(r2.name);
        }
        options.r2Buckets = r2Buckets;
      }

      // D1 databases
      if (bindings.d1 && bindings.d1.length > 0) {
        const d1Databases: Record<string, string> = {};
        for (const d1 of bindings.d1) {
          d1Databases[d1.name] = d1.databaseId || d1.name;
        }
        options.d1Databases = d1Databases;
      }

      // Durable Objects
      if (bindings.durableObjects && bindings.durableObjects.length > 0) {
        const durableObjects: Record<string, string | { className: string; scriptName?: string }> = {};
        for (const do_ of bindings.durableObjects) {
          if (do_.scriptName) {
            durableObjects[do_.name] = {
              className: do_.className,
              scriptName: do_.scriptName,
            };
          } else {
            durableObjects[do_.name] = do_.className;
          }
        }
        options.durableObjects = durableObjects;
      }

      // Environment variables
      if (bindings.vars) {
        options.bindings = bindings.vars;
      }
    }

    // Create instance
    this._miniflare = new Miniflare(options);
  }

  /**
   * Execute script in fallback VM mode
   */
  private async executeInVm(script: string, request: ExecuteRequest): Promise<Response> {
    // Simple VM-based execution for fallback
    // This is a very basic implementation and doesn't support all features

    // Check for fetch handler
    if (!script.includes('fetch')) {
      throw new Error('Script must have a fetch handler');
    }

    // Create a simple context
    const context: any = {
      Request: Request,
      Response: Response,
      Headers: Headers,
      URL: URL,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Promise,
      fetch: globalThis.fetch,
    };

    // Add mock bindings
    const env: any = {};
    if (request.bindings) {
      // Mock KV namespaces
      if (request.bindings.kv) {
        for (const kv of request.bindings.kv) {
          const storage = new Map<string, any>();
          env[kv.name] = {
            async get(key: string) {
              return storage.get(key) || null;
            },
            async put(key: string, value: any) {
              storage.set(key, value);
            },
            async delete(key: string) {
              storage.delete(key);
            },
            async list() {
              return { keys: Array.from(storage.keys()).map(name => ({ name })) };
            },
          };
        }
      }

      // Mock R2 buckets
      if (request.bindings.r2) {
        for (const r2 of request.bindings.r2) {
          const storage = new Map<string, any>();
          env[r2.name] = {
            async get(key: string) {
              const value = storage.get(key);
              if (!value) return null;
              return {
                async text() {
                  return value;
                },
                async arrayBuffer() {
                  return new TextEncoder().encode(value).buffer;
                },
              };
            },
            async put(key: string, value: any) {
              if (typeof value === 'string') {
                storage.set(key, value);
              } else if (value instanceof ReadableStream) {
                const reader = value.getReader();
                const chunks = [];
                while (true) {
                  const { done, value: chunk } = await reader.read();
                  if (done) break;
                  chunks.push(chunk);
                }
                storage.set(key, new TextDecoder().decode(Buffer.concat(chunks)));
              }
            },
            async delete(key: string) {
              storage.delete(key);
            },
          };
        }
      }

      // Mock D1 databases
      if (request.bindings.d1) {
        for (const d1 of request.bindings.d1) {
          env[d1.name] = {
            async prepare(query: string) {
              return {
                async first() {
                  // Simple mock - return dummy data for "SELECT 1"
                  if (query.includes('SELECT 1')) {
                    return { num: 1 };
                  }
                  return null;
                },
                async all() {
                  return { results: [] };
                },
                async run() {
                  return { success: true };
                },
              };
            },
          };
        }
      }
    }

    // Execute script in VM context
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFunction(
      'Request',
      'Response',
      'Headers',
      'URL',
      'console',
      'env',
      'ctx',
      `
      ${script}

      const handler = (typeof exports !== 'undefined' && exports.default) ||
                      (typeof module !== 'undefined' && module.exports && module.exports.default);

      if (!handler || !handler.fetch) {
        throw new Error('No fetch handler found');
      }

      const request = new Request('${request.url}', {
        method: '${request.method}',
        headers: ${JSON.stringify(request.headers || {})},
        body: ${request.body ? `'${request.body}'` : 'undefined'}
      });

      return handler.fetch(request, env, ctx);
    `
    );

    try {
      return await fn(Request, Response, Headers, URL, console, env, {});
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get Miniflare log level from config
   */
  private getLogLevel(): any {
    switch (this.config.logLevel) {
      case 'debug':
        return { level: 'DEBUG' };
      case 'info':
        return { level: 'INFO' };
      case 'warn':
        return { level: 'WARN' };
      case 'error':
        return { level: 'ERROR' };
      case 'none':
        return { level: 'NONE' };
      default:
        return { level: 'INFO' };
    }
  }

  /**
   * Cleanup mock method for tests
   */
  async cleanup(): Promise<void> {
    if (this._miniflare) {
      await this._miniflare.dispose();
      this._miniflare = null;
    }
  }

  /**
   * Shutdown the adapter
   */
  async shutdown(): Promise<void> {
    if (!this._initialized) {
      return;
    }

    if (this._miniflare) {
      try {
        await this._miniflare.dispose();
        this._miniflare = null;
      } catch (error) {
        // Log errors during cleanup
        if (this.config.logLevel === 'debug' || this.config.logLevel === 'warn') {
          console.log(JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'warn',
            service: 'openflare-runtime',
            message: 'Error during miniflare cleanup',
            error: error instanceof Error ? error.message : String(error),
          }));
        }
      }
    }

    this._currentScript = null;
    this._initialized = false;
  }
}
