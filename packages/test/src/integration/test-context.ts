/**
 * TestContext - Unified access to all OpenFlare packages during testing
 *
 * Provides a single interface to interact with:
 * - Runtime (DO lifecycle)
 * - API (HTTP endpoints)
 * - Storage (KV, R2, D1)
 * - Queues and Workflows
 *
 * @module integration/test-context
 */

import type { TestRuntime, MockStorage } from './test-runtime.js'
import type { OpenFlareRuntime, ManagedDOInstance } from '@openflare/runtime'
import type { ApiServer } from '@openflare/api'

/**
 * TestContext - Unified interface for integration testing
 *
 * @example
 * ```typescript
 * const runtime = await createTestRuntime()
 * const ctx = new TestContext(runtime)
 *
 * // Create a DO
 * const counter = await ctx.createDO('Counter', 'counter-1')
 *
 * // Access storage
 * const kv = ctx.kv('MY_KV')
 * await kv.put('key', 'value')
 *
 * // Make HTTP requests
 * const response = await ctx.fetch('/api/workers')
 * ```
 */
export class TestContext {
  constructor(private readonly runtime: TestRuntime) {}

  /**
   * Get the underlying OpenFlare runtime
   */
  getRuntime(): OpenFlareRuntime {
    return this.runtime.getRuntime()
  }

  /**
   * Get the API server instance
   */
  getApiServer(): ApiServer {
    return this.runtime.getApiServer()
  }

  /**
   * Get the base URL for API requests
   */
  getBaseUrl(): string {
    return this.runtime.getBaseUrl()
  }

  /**
   * Create or get a Durable Object instance
   *
   * @param className - DO class name
   * @param id - DO instance ID
   * @returns Managed DO instance
   */
  async createDO(className: string, id: string): Promise<ManagedDOInstance> {
    return await this.runtime.createDO(className, id)
  }

  /**
   * Get an existing DO instance
   *
   * @param id - DO instance ID
   * @returns Managed DO instance or undefined
   */
  getDO(id: string): ManagedDOInstance | undefined {
    return this.runtime.getDO(id)
  }

  /**
   * Create a DO stub for communication between DOs
   *
   * @param className - Target DO class name
   * @param id - Target DO instance ID
   * @returns DO stub interface
   */
  async createDOStub(className: string, id: string): Promise<DOStub> {
    const instance = await this.createDO(className, id)
    return new DOStub(instance, this)
  }

  /**
   * Get or create a KV namespace
   *
   * @param name - Namespace name
   * @returns Mock KV namespace
   */
  kv(name: string): MockStorage {
    return this.runtime.getKVNamespace(name)
  }

  /**
   * Get or create an R2 bucket
   *
   * @param name - Bucket name
   * @returns Mock R2 bucket
   */
  r2(name: string): MockStorage {
    return this.runtime.getR2Bucket(name)
  }

  /**
   * Get or create a D1 database
   *
   * @param name - Database name
   * @returns Mock D1 database
   */
  d1(name: string): any {
    return this.runtime.getD1Database(name)
  }

  /**
   * Make an HTTP request to the API server
   *
   * @param path - Request path (relative to base URL)
   * @param init - Fetch init options
   * @returns Response
   */
  async fetch(path: string, init?: RequestInit): Promise<Response> {
    const url = `${this.getBaseUrl()}${path}`
    return await fetch(url, init)
  }

  /**
   * Send a message to a queue (simulated)
   *
   * @param queueName - Queue name
   * @param message - Message payload
   */
  async sendToQueue(queueName: string, message: any): Promise<void> {
    // TODO: Implement queue simulation
    throw new Error('Queue simulation not yet implemented')
  }

  /**
   * Start a workflow (simulated)
   *
   * @param workflowName - Workflow name
   * @param input - Workflow input
   */
  async startWorkflow(workflowName: string, input: any): Promise<string> {
    // TODO: Implement workflow simulation
    throw new Error('Workflow simulation not yet implemented')
  }

  /**
   * Wait for a workflow to complete (simulated)
   *
   * @param workflowId - Workflow instance ID
   * @param timeoutMs - Timeout in milliseconds
   */
  async waitForWorkflow(workflowId: string, timeoutMs: number = 5000): Promise<any> {
    // TODO: Implement workflow wait
    throw new Error('Workflow wait not yet implemented')
  }

  /**
   * Clean up the test context
   */
  async cleanup(): Promise<void> {
    await this.runtime.cleanup()
  }
}

/**
 * DO Stub - Simulates DO-to-DO communication
 *
 * Provides an interface for calling methods on a target DO instance.
 */
export class DOStub {
  constructor(
    private readonly instance: ManagedDOInstance,
    private readonly context: TestContext
  ) {}

  /**
   * Get the DO instance ID
   */
  get id(): string {
    return this.instance.id
  }

  /**
   * Call a method on the target DO
   *
   * For testing, this simulates method invocation by:
   * 1. Accessing the DO's state
   * 2. Executing the operation
   * 3. Returning the result
   *
   * @param method - Method name
   * @param args - Method arguments
   * @returns Method result
   */
  async call<T = any>(method: string, ...args: any[]): Promise<T> {
    // In a real implementation, this would invoke the actual DO method
    // For testing, we simulate by directly manipulating state

    const runtime = this.context.getRuntime()
    const result = await runtime.invoke(this.instance, method, args, {
      persist: false, // Don't auto-persist during tests
    })

    return result.result as T
  }

  /**
   * Access the DO's storage directly
   */
  get storage() {
    return this.instance.state.storage
  }

  /**
   * Get the DO's state
   */
  get state() {
    return this.instance.state
  }
}

/**
 * Helper function to create a test context
 *
 * @example
 * ```typescript
 * const ctx = await createTestContext({ debug: true })
 * try {
 *   // Use ctx
 * } finally {
 *   await ctx.cleanup()
 * }
 * ```
 */
export async function createTestContext(config?: any): Promise<TestContext> {
  const { createTestRuntime } = await import('./test-runtime.js')
  const runtime = await createTestRuntime(config)
  return new TestContext(runtime)
}
