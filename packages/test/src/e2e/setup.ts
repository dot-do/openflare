/**
 * E2E Test Setup/Teardown Utilities
 *
 * Provides lifecycle management for E2E tests including:
 * - Global test setup (before all tests)
 * - Per-suite setup (before each describe block)
 * - Per-test setup (before each test)
 * - Cleanup and resource management
 *
 * @module
 */

import type { TestTarget } from '../runners/index.js'

/**
 * Callback function for setup/teardown operations.
 */
export type SetupCallback = () => void | Promise<void>

/**
 * Callback function for cleanup operations.
 * Receives an optional error if the test failed.
 */
export type CleanupCallback = (error?: Error) => void | Promise<void>

/**
 * Configuration for the E2E test suite.
 */
export interface E2ESetupConfig {
  /** Target runtime to test against (default: 'openflare') */
  target?: TestTarget
  /** Global timeout for all tests in ms (default: 30000) */
  timeout?: number
  /** Whether to enable verbose logging (default: false) */
  verbose?: boolean
  /** Working directory for file operations */
  workDir?: string
  /** Cleanup temporary files after test (default: true) */
  cleanupOnExit?: boolean
}

/**
 * Resource that needs cleanup after tests.
 */
export interface CleanupResource {
  /** Unique identifier for the resource */
  id: string
  /** Type of resource for logging */
  type: 'file' | 'process' | 'network' | 'database' | 'custom'
  /** Cleanup function to call */
  cleanup: CleanupCallback
  /** Whether cleanup has already been called */
  cleaned: boolean
}

/**
 * Manages E2E test setup and teardown lifecycle.
 *
 * Provides a structured way to:
 * - Register setup callbacks that run before tests
 * - Register cleanup callbacks that run after tests
 * - Track resources that need cleanup
 * - Handle errors during setup/teardown
 *
 * @example
 * ```ts
 * const setup = new E2ETestSetup({ target: 'openflare' })
 *
 * // Register setup
 * setup.beforeAll(async () => {
 *   await initializeDatabase()
 * })
 *
 * setup.beforeEach(async () => {
 *   await seedTestData()
 * })
 *
 * // Register cleanup
 * setup.afterEach(async () => {
 *   await clearTestData()
 * })
 *
 * setup.afterAll(async () => {
 *   await closeDatabase()
 * })
 *
 * // Run setup
 * await setup.runGlobalSetup()
 * ```
 */
export class E2ETestSetup {
  private config: Required<E2ESetupConfig>
  private beforeAllCallbacks: SetupCallback[] = []
  private afterAllCallbacks: CleanupCallback[] = []
  private beforeEachCallbacks: SetupCallback[] = []
  private afterEachCallbacks: CleanupCallback[] = []
  private resources: Map<string, CleanupResource> = new Map()
  private globalSetupComplete = false
  private currentTestError?: Error

  /**
   * Creates a new E2E test setup manager.
   *
   * @param config - Configuration options
   */
  constructor(config: E2ESetupConfig = {}) {
    this.config = {
      target: config.target ?? 'openflare',
      timeout: config.timeout ?? 30000,
      verbose: config.verbose ?? false,
      workDir: config.workDir ?? process.cwd(),
      cleanupOnExit: config.cleanupOnExit ?? true,
    }

    // Register process exit handler for cleanup
    if (this.config.cleanupOnExit) {
      process.on('exit', () => {
        this.runCleanupSync()
      })

      // Handle signals for graceful shutdown
      const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP']
      for (const signal of signals) {
        process.on(signal, async () => {
          await this.runGlobalTeardown()
          process.exit(0)
        })
      }
    }
  }

  /**
   * Gets the current configuration.
   */
  getConfig(): Readonly<Required<E2ESetupConfig>> {
    return this.config
  }

  /**
   * Registers a callback to run before all tests.
   *
   * Multiple callbacks are run in registration order.
   * If any callback fails, subsequent callbacks are not run.
   *
   * @param callback - Setup function to run
   */
  beforeAll(callback: SetupCallback): void {
    this.beforeAllCallbacks.push(callback)
  }

  /**
   * Registers a callback to run after all tests.
   *
   * Multiple callbacks are run in reverse registration order (LIFO).
   * All callbacks are attempted even if some fail.
   *
   * @param callback - Cleanup function to run
   */
  afterAll(callback: CleanupCallback): void {
    this.afterAllCallbacks.push(callback)
  }

  /**
   * Registers a callback to run before each test.
   *
   * @param callback - Setup function to run
   */
  beforeEach(callback: SetupCallback): void {
    this.beforeEachCallbacks.push(callback)
  }

  /**
   * Registers a callback to run after each test.
   *
   * @param callback - Cleanup function to run
   */
  afterEach(callback: CleanupCallback): void {
    this.afterEachCallbacks.push(callback)
  }

  /**
   * Registers a resource that needs cleanup.
   *
   * Resources are cleaned up in reverse registration order during teardown.
   * You can also manually clean up a resource using `cleanupResource()`.
   *
   * @param resource - The resource to track
   */
  registerResource(resource: Omit<CleanupResource, 'cleaned'>): void {
    this.resources.set(resource.id, { ...resource, cleaned: false })
    this.log(`Registered ${resource.type} resource: ${resource.id}`)
  }

  /**
   * Manually cleans up a specific resource.
   *
   * @param id - The resource ID to clean up
   * @returns True if the resource was cleaned up, false if not found or already cleaned
   */
  async cleanupResource(id: string): Promise<boolean> {
    const resource = this.resources.get(id)
    if (!resource || resource.cleaned) {
      return false
    }

    try {
      this.log(`Cleaning up ${resource.type} resource: ${id}`)
      await resource.cleanup()
      resource.cleaned = true
      return true
    } catch (error) {
      this.log(`Error cleaning up resource ${id}: ${error}`, 'error')
      resource.cleaned = true // Mark as cleaned to prevent retry
      return false
    }
  }

  /**
   * Runs all global setup callbacks.
   *
   * Should be called once before running any tests.
   *
   * @throws Error if any setup callback fails
   */
  async runGlobalSetup(): Promise<void> {
    if (this.globalSetupComplete) {
      this.log('Global setup already complete, skipping')
      return
    }

    this.log('Running global setup...')

    for (const callback of this.beforeAllCallbacks) {
      try {
        await Promise.race([
          callback(),
          this.timeoutPromise(this.config.timeout, 'Global setup timed out'),
        ])
      } catch (error) {
        this.log(`Global setup failed: ${error}`, 'error')
        throw error
      }
    }

    this.globalSetupComplete = true
    this.log('Global setup complete')
  }

  /**
   * Runs all per-test setup callbacks.
   *
   * Should be called before each individual test.
   *
   * @throws Error if any setup callback fails
   */
  async runTestSetup(): Promise<void> {
    this.currentTestError = undefined
    this.log('Running test setup...')

    for (const callback of this.beforeEachCallbacks) {
      try {
        await Promise.race([
          callback(),
          this.timeoutPromise(this.config.timeout / 2, 'Test setup timed out'),
        ])
      } catch (error) {
        this.log(`Test setup failed: ${error}`, 'error')
        throw error
      }
    }

    this.log('Test setup complete')
  }

  /**
   * Runs all per-test teardown callbacks.
   *
   * Should be called after each individual test.
   * All callbacks are attempted even if some fail.
   *
   * @param error - Optional error from the test (if it failed)
   */
  async runTestTeardown(error?: Error): Promise<void> {
    this.currentTestError = error
    this.log('Running test teardown...')

    const errors: Error[] = []

    // Run in reverse order (LIFO)
    for (const callback of [...this.afterEachCallbacks].reverse()) {
      try {
        await Promise.race([
          callback(error),
          this.timeoutPromise(this.config.timeout / 2, 'Test teardown timed out'),
        ])
      } catch (err) {
        this.log(`Test teardown error: ${err}`, 'error')
        errors.push(err instanceof Error ? err : new Error(String(err)))
      }
    }

    this.log('Test teardown complete')

    if (errors.length > 0 && !error) {
      throw new AggregateError(errors, 'Test teardown failed')
    }
  }

  /**
   * Runs all global teardown callbacks and cleans up resources.
   *
   * Should be called once after all tests complete.
   * All callbacks are attempted even if some fail.
   */
  async runGlobalTeardown(): Promise<void> {
    this.log('Running global teardown...')

    const errors: Error[] = []

    // Clean up all registered resources first
    const resourceIds = [...this.resources.keys()].reverse()
    for (const id of resourceIds) {
      try {
        await this.cleanupResource(id)
      } catch (error) {
        errors.push(error instanceof Error ? error : new Error(String(error)))
      }
    }

    // Run afterAll callbacks in reverse order
    for (const callback of [...this.afterAllCallbacks].reverse()) {
      try {
        await Promise.race([
          callback(this.currentTestError),
          this.timeoutPromise(this.config.timeout, 'Global teardown timed out'),
        ])
      } catch (err) {
        this.log(`Global teardown error: ${err}`, 'error')
        errors.push(err instanceof Error ? err : new Error(String(err)))
      }
    }

    this.globalSetupComplete = false
    this.log('Global teardown complete')

    if (errors.length > 0) {
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        service: 'openflare-test',
        message: 'Teardown errors occurred',
        errorCount: errors.length,
        errors: errors.map(e => e.message),
      }))
    }
  }

  /**
   * Synchronous cleanup for process exit handler.
   * Only cleans resources that support sync cleanup.
   * @internal
   */
  private runCleanupSync(): void {
    for (const [id, resource] of this.resources) {
      if (!resource.cleaned) {
        try {
          // Attempt cleanup - may not work for async resources
          const result = resource.cleanup()
          if (result instanceof Promise) {
            // Can't await in sync context, log warning
            console.log(JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'warn',
              service: 'openflare-test',
              message: 'Resource requires async cleanup, may not complete',
              resourceId: id,
            }))
          }
          resource.cleaned = true
        } catch (error) {
          console.log(JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'error',
            service: 'openflare-test',
            message: 'Sync cleanup failed for resource',
            resourceId: id,
            error: error instanceof Error ? error.message : String(error),
          }))
        }
      }
    }
  }

  /**
   * Creates a promise that rejects after a timeout.
   * @internal
   */
  private timeoutPromise(ms: number, message: string): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms)
    })
  }

  /**
   * Logs a message if verbose mode is enabled.
   * @internal
   */
  private log(message: string, level: 'info' | 'error' = 'info'): void {
    if (this.config.verbose) {
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        service: 'openflare-test',
        component: 'E2ESetup',
        message,
      }))
    }
  }
}

/**
 * Creates a setup manager with common test patterns pre-configured.
 *
 * @param config - Configuration options
 * @returns Configured E2ETestSetup instance
 *
 * @example
 * ```ts
 * const setup = createE2ESetup({
 *   target: 'openflare',
 *   verbose: true,
 * })
 *
 * await setup.runGlobalSetup()
 * // ... run tests ...
 * await setup.runGlobalTeardown()
 * ```
 */
export function createE2ESetup(config: E2ESetupConfig = {}): E2ETestSetup {
  return new E2ETestSetup(config)
}

/**
 * Wraps a test function with automatic setup/teardown.
 *
 * @param setup - The E2ETestSetup instance
 * @param testFn - The test function to wrap
 * @returns Wrapped test function
 *
 * @example
 * ```ts
 * const setup = createE2ESetup()
 *
 * it('should do something', withSetup(setup, async () => {
 *   // Test code here
 * }))
 * ```
 */
export function withSetup<T>(
  setup: E2ETestSetup,
  testFn: () => T | Promise<T>
): () => Promise<T> {
  return async () => {
    await setup.runTestSetup()
    let error: Error | undefined
    try {
      return await testFn()
    } catch (err) {
      error = err instanceof Error ? err : new Error(String(err))
      throw error
    } finally {
      await setup.runTestTeardown(error)
    }
  }
}

/**
 * Helper to create a timeout promise for test operations.
 *
 * @param ms - Timeout in milliseconds
 * @param operation - Description of the operation (for error message)
 * @returns Promise that rejects after timeout
 *
 * @example
 * ```ts
 * await Promise.race([
 *   someAsyncOperation(),
 *   timeout(5000, 'Operation')
 * ])
 * ```
 */
export function timeout(ms: number, operation: string): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`${operation} timed out after ${ms}ms`)), ms)
  })
}

/**
 * Retries a function until it succeeds or max attempts reached.
 *
 * @param fn - Function to retry
 * @param maxAttempts - Maximum number of attempts (default: 3)
 * @param delayMs - Delay between attempts in ms (default: 100)
 * @returns Result of the function
 *
 * @example
 * ```ts
 * const result = await retry(async () => {
 *   return await flakeyOperation()
 * }, 3, 500)
 * ```
 */
export async function retry<T>(
  fn: () => T | Promise<T>,
  maxAttempts: number = 3,
  delayMs: number = 100
): Promise<T> {
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }
  }

  throw lastError
}
