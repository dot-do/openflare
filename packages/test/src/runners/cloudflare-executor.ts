/**
 * Cloudflare Remote Executor
 *
 * Executes test bundles against deployed Cloudflare Workers.
 * Provides remote execution capability for the multi-target runner.
 *
 * @module
 */

import type { TargetExecutor, TestTarget } from './index.js'
import type { TestCaseResult } from '../expectations/index.js'

/**
 * Configuration for the Cloudflare remote executor.
 */
export interface CloudflareExecutorConfig {
  /** The URL of the deployed Cloudflare Worker */
  workerUrl: string
  /** Optional Cloudflare account ID for authenticated requests */
  accountId?: string
  /** Optional API token for authenticated requests */
  apiToken?: string
  /** Request timeout in milliseconds (default: 30000) */
  timeout?: number
  /** Custom headers to include in requests */
  headers?: Record<string, string>
}

/**
 * Test bundle format sent to the conformance worker.
 */
export interface TestBundle {
  /** The JavaScript code to execute */
  code: string
  /** Optional timeout for the test execution */
  timeout?: number
  /** Optional metadata for the test */
  metadata?: Record<string, unknown>
}

/**
 * Response format from the conformance worker.
 */
export interface ConformanceWorkerResponse {
  /** Whether the execution was successful */
  success: boolean
  /** Test results array */
  results: TestCaseResult[]
  /** Error message if execution failed */
  error?: string
  /** Execution time in milliseconds */
  duration?: number
}

/**
 * Error thrown when the Cloudflare worker request fails.
 */
export class CloudflareExecutorError extends Error {
  readonly statusCode?: number
  readonly response?: string

  constructor(message: string, statusCode?: number, response?: string) {
    super(message)
    this.name = 'CloudflareExecutorError'
    this.statusCode = statusCode
    this.response = response
  }
}

/**
 * Remote executor that runs tests against a deployed Cloudflare Worker.
 *
 * This executor POSTs test bundles to a conformance worker endpoint,
 * which executes the tests and returns the results. It supports:
 * - Authenticated requests via API token
 * - Configurable timeouts
 * - Proper error handling for network failures
 *
 * @example
 * ```ts
 * const executor = new CloudflareRemoteExecutor({
 *   workerUrl: 'https://conformance.example.workers.dev',
 *   timeout: 60000,
 * })
 *
 * const results = await executor.execute(bundleCode)
 * console.log('Test results:', results)
 *
 * await executor.dispose()
 * ```
 *
 * @example
 * ```ts
 * // With authentication
 * const executor = new CloudflareRemoteExecutor({
 *   workerUrl: 'https://conformance.example.workers.dev',
 *   accountId: 'abc123',
 *   apiToken: process.env.CLOUDFLARE_API_TOKEN,
 * })
 * ```
 */
export class CloudflareRemoteExecutor implements TargetExecutor {
  readonly target: TestTarget = 'cloudflare'

  private workerUrl: string
  private accountId?: string
  private apiToken?: string
  private defaultTimeout: number
  private headers: Record<string, string>
  private disposed = false
  private abortController: AbortController | null = null

  /**
   * Creates a new Cloudflare remote executor.
   *
   * @param config - Configuration for the executor
   * @throws Error if workerUrl is not provided
   */
  constructor(config: CloudflareExecutorConfig) {
    if (!config.workerUrl) {
      throw new Error('CloudflareRemoteExecutor requires a workerUrl')
    }

    this.workerUrl = config.workerUrl
    this.accountId = config.accountId
    this.apiToken = config.apiToken
    this.defaultTimeout = config.timeout ?? 30000
    this.headers = config.headers ?? {}
  }

  /**
   * Executes a test bundle against the remote Cloudflare Worker.
   *
   * @param bundle - JavaScript code to execute
   * @param timeout - Optional timeout in milliseconds (overrides default)
   * @returns Array of test case results
   * @throws CloudflareExecutorError if the request fails
   */
  async execute(bundle: string, timeout?: number): Promise<TestCaseResult[]> {
    if (this.disposed) {
      throw new Error('Executor has been disposed')
    }

    const effectiveTimeout = timeout ?? this.defaultTimeout

    // Create abort controller for timeout handling
    this.abortController = new AbortController()
    const timeoutId = setTimeout(() => {
      this.abortController?.abort()
    }, effectiveTimeout)

    try {
      const requestBody: TestBundle = {
        code: bundle,
        timeout: effectiveTimeout,
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...this.headers,
      }

      // Add authentication header if API token is provided
      if (this.apiToken) {
        headers['Authorization'] = `Bearer ${this.apiToken}`
      }

      // Add account ID header if provided
      if (this.accountId) {
        headers['CF-Account-ID'] = this.accountId
      }

      const response = await fetch(this.workerUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: this.abortController.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        const responseText = await response.text().catch(() => '')
        throw new CloudflareExecutorError(
          `Worker request failed with status ${response.status}: ${response.statusText}`,
          response.status,
          responseText
        )
      }

      const data = await response.json() as ConformanceWorkerResponse

      if (!data.success && data.error) {
        // Worker executed but reported an error
        return [{
          name: 'Harness error',
          status: 'fail',
          message: data.error,
        }]
      }

      // Normalize results to ensure proper status types
      return (data.results || []).map(result => ({
        name: result.name,
        status: this.normalizeStatus(result.status),
        message: result.message,
        duration: result.duration,
      }))

    } catch (err) {
      clearTimeout(timeoutId)

      if (err instanceof CloudflareExecutorError) {
        throw err
      }

      // Handle abort/timeout
      if (err instanceof Error && err.name === 'AbortError') {
        // Try to extract test names from the bundle for better reporting
        const testNames = this.extractTestNamesFromBundle(bundle)
        if (testNames.length > 0) {
          return testNames.map(name => ({
            name,
            status: 'timeout' as const,
            message: 'Request to Cloudflare Worker timed out',
          }))
        }
        return [{
          name: 'Test execution',
          status: 'timeout' as const,
          message: 'Request to Cloudflare Worker timed out',
        }]
      }

      // Handle network errors
      if (err instanceof TypeError && err.message.includes('fetch')) {
        throw new CloudflareExecutorError(
          `Network error connecting to worker: ${err.message}`
        )
      }

      throw new CloudflareExecutorError(
        `Failed to execute tests: ${err instanceof Error ? err.message : String(err)}`
      )

    } finally {
      this.abortController = null
    }
  }

  /**
   * Normalizes status values to the expected TestCaseResult status type.
   * @internal
   */
  private normalizeStatus(status: string): 'pass' | 'fail' | 'skip' | 'timeout' {
    switch (status) {
      case 'pass':
        return 'pass'
      case 'fail':
        return 'fail'
      case 'skip':
        return 'skip'
      case 'timeout':
        return 'timeout'
      default:
        return 'fail'
    }
  }

  /**
   * Extracts test names from a bundle for timeout reporting.
   * @internal
   */
  private extractTestNamesFromBundle(bundle: string): string[] {
    const testNames: string[] = []
    const testNamePattern = /\b(?:test|async_test|promise_test)\s*\([\s\S]*?,\s*["']([^"']+)["']/g
    let match

    while ((match = testNamePattern.exec(bundle)) !== null) {
      const name = match[1]
      if (!testNames.includes(name)) {
        testNames.push(name)
      }
    }

    return testNames
  }

  /**
   * Disposes the executor and cancels any pending requests.
   * Safe to call multiple times.
   */
  async dispose(): Promise<void> {
    if (this.disposed) {
      return
    }

    // Abort any pending request
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }

    this.disposed = true
  }
}

/**
 * Creates a CloudflareRemoteExecutor from environment variables.
 *
 * Reads configuration from:
 * - CLOUDFLARE_WORKER_URL - Required: URL of the deployed worker
 * - CLOUDFLARE_API_TOKEN - Optional: API token for authentication
 * - CLOUDFLARE_ACCOUNT_ID - Optional: Account ID for authenticated requests
 * - CLOUDFLARE_EXECUTOR_TIMEOUT - Optional: Timeout in milliseconds
 *
 * @returns Configured CloudflareRemoteExecutor, or null if CLOUDFLARE_WORKER_URL is not set
 *
 * @example
 * ```ts
 * const executor = createCloudflareExecutorFromEnv()
 * if (executor) {
 *   const results = await executor.execute(bundle)
 * }
 * ```
 */
export function createCloudflareExecutorFromEnv(): CloudflareRemoteExecutor | null {
  const workerUrl = process.env.CLOUDFLARE_WORKER_URL
  if (!workerUrl) {
    return null
  }

  const config: CloudflareExecutorConfig = {
    workerUrl,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    timeout: process.env.CLOUDFLARE_EXECUTOR_TIMEOUT
      ? parseInt(process.env.CLOUDFLARE_EXECUTOR_TIMEOUT, 10)
      : undefined,
  }

  return new CloudflareRemoteExecutor(config)
}
