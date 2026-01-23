/**
 * Integration test helper functions
 *
 * Utilities for common testing scenarios:
 * - DO lifecycle management
 * - HTTP request helpers
 * - Storage assertions
 * - Async utilities
 *
 * @module integration/helpers
 */

import type { TestContext } from './test-context.js'
import type { ManagedDOInstance } from '@openflare/runtime'
import type { MockStorage } from './test-runtime.js'

// ============================================================================
// DO Helpers
// ============================================================================

/**
 * Create multiple DO instances at once
 *
 * @example
 * ```typescript
 * const [do1, do2, do3] = await createDOs(ctx, [
 *   ['Counter', 'counter-1'],
 *   ['Counter', 'counter-2'],
 *   ['Session', 'session-xyz']
 * ])
 * ```
 */
export async function createDOs(
  ctx: TestContext,
  specs: Array<[className: string, id: string]>
): Promise<ManagedDOInstance[]> {
  return await Promise.all(specs.map(([className, id]) => ctx.createDO(className, id)))
}

/**
 * Wait for a DO to reach a specific state
 *
 * @example
 * ```typescript
 * await waitForDOState(ctx, 'counter-1', async (instance) => {
 *   const count = await instance.state.storage.get('count')
 *   return count >= 10
 * })
 * ```
 */
export async function waitForDOState(
  ctx: TestContext,
  doId: string,
  condition: (instance: ManagedDOInstance) => Promise<boolean>,
  timeoutMs: number = 5000
): Promise<void> {
  const startTime = Date.now()

  while (Date.now() - startTime < timeoutMs) {
    const instance = ctx.getDO(doId)
    if (instance && (await condition(instance))) {
      return
    }
    await sleep(100)
  }

  throw new Error(`Timeout waiting for DO ${doId} to reach expected state`)
}

/**
 * Execute a series of operations on a DO with automatic state persistence
 *
 * @example
 * ```typescript
 * await withDO(ctx, 'Counter', 'counter-1', async (instance) => {
 *   await instance.state.storage.put('count', 0)
 *   const count = await instance.state.storage.get('count')
 *   return count
 * })
 * ```
 */
export async function withDO<T>(
  ctx: TestContext,
  className: string,
  id: string,
  fn: (instance: ManagedDOInstance) => Promise<T>
): Promise<T> {
  const instance = await ctx.createDO(className, id)
  try {
    return await fn(instance)
  } finally {
    // Optionally persist state after operations
    if (instance.dirty) {
      await ctx.getRuntime().persist(id)
    }
  }
}

// ============================================================================
// HTTP Helpers
// ============================================================================

/**
 * Make a JSON POST request to the API
 *
 * @example
 * ```typescript
 * const result = await postJSON(ctx, '/api/workers', {
 *   name: 'my-worker',
 *   script: '...'
 * })
 * ```
 */
export async function postJSON(ctx: TestContext, path: string, body: any): Promise<Response> {
  return await ctx.fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/**
 * Make a GET request and parse JSON response
 *
 * @example
 * ```typescript
 * const data = await getJSON(ctx, '/api/workers/my-worker')
 * ```
 */
export async function getJSON<T = unknown>(ctx: TestContext, path: string): Promise<T> {
  const response = await ctx.fetch(path)
  if (!response.ok) {
    throw new Error(`GET ${path} failed: ${response.status} ${response.statusText}`)
  }
  return (await response.json()) as T
}

/**
 * Assert that an HTTP response has a specific status code
 *
 * @example
 * ```typescript
 * const response = await ctx.fetch('/api/workers')
 * assertStatus(response, 200)
 * ```
 */
export function assertStatus(response: Response, expectedStatus: number): void {
  if (response.status !== expectedStatus) {
    throw new Error(
      `Expected status ${expectedStatus}, got ${response.status}: ${response.statusText}`
    )
  }
}

/**
 * Assert that an HTTP response is OK (2xx)
 *
 * @example
 * ```typescript
 * const response = await ctx.fetch('/api/workers')
 * assertOk(response)
 * ```
 */
export function assertOk(response: Response): void {
  if (!response.ok) {
    throw new Error(`Expected OK response, got ${response.status}: ${response.statusText}`)
  }
}

// ============================================================================
// Storage Helpers
// ============================================================================

/**
 * Populate a KV namespace with test data
 *
 * @example
 * ```typescript
 * await populateKV(ctx.kv('MY_KV'), {
 *   'user:1': { name: 'Alice' },
 *   'user:2': { name: 'Bob' }
 * })
 * ```
 */
export async function populateKV(kv: MockStorage, data: Record<string, any>): Promise<void> {
  await Promise.all(Object.entries(data).map(([key, value]) => kv.put(key, value)))
}

/**
 * Assert that a KV key has a specific value
 *
 * @example
 * ```typescript
 * await assertKVEquals(ctx.kv('MY_KV'), 'user:1', { name: 'Alice' })
 * ```
 */
export async function assertKVEquals(
  kv: MockStorage,
  key: string,
  expected: any
): Promise<void> {
  const actual = await kv.get(key)
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `KV assertion failed for key "${key}": expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    )
  }
}

/**
 * Assert that a KV key exists
 *
 * @example
 * ```typescript
 * await assertKVExists(ctx.kv('MY_KV'), 'user:1')
 * ```
 */
export async function assertKVExists(kv: MockStorage, key: string): Promise<void> {
  const value = await kv.get(key)
  if (value === undefined) {
    throw new Error(`KV assertion failed: key "${key}" does not exist`)
  }
}

/**
 * Clear all data from storage namespaces
 *
 * @example
 * ```typescript
 * await clearStorage(ctx.kv('MY_KV'), ctx.r2('MY_BUCKET'))
 * ```
 */
export async function clearStorage(...storages: MockStorage[]): Promise<void> {
  await Promise.all(storages.map(s => s.clear()))
}

// ============================================================================
// Async Utilities
// ============================================================================

/**
 * Sleep for a specified duration
 *
 * @param ms - Duration in milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Wait for a condition to become true
 *
 * @example
 * ```typescript
 * await waitFor(async () => {
 *   const value = await kv.get('ready')
 *   return value === true
 * }, 5000)
 * ```
 */
export async function waitFor(
  condition: () => Promise<boolean> | boolean,
  timeoutMs: number = 5000,
  intervalMs: number = 100
): Promise<void> {
  const startTime = Date.now()

  while (Date.now() - startTime < timeoutMs) {
    if (await condition()) {
      return
    }
    await sleep(intervalMs)
  }

  throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`)
}

/**
 * Retry an operation with exponential backoff
 *
 * @example
 * ```typescript
 * const result = await retry(
 *   () => fetchData(),
 *   { maxAttempts: 3, backoffMs: 100 }
 * )
 * ```
 */
export async function retry<T>(
  fn: () => Promise<T>,
  options: {
    maxAttempts?: number
    backoffMs?: number
    backoffFactor?: number
  } = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts || 3
  const backoffMs = options.backoffMs || 100
  const backoffFactor = options.backoffFactor || 2

  let lastError: Error | undefined
  let delay = backoffMs

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error as Error
      if (attempt < maxAttempts) {
        await sleep(delay)
        delay *= backoffFactor
      }
    }
  }

  throw new Error(
    `Operation failed after ${maxAttempts} attempts: ${lastError?.message || 'Unknown error'}`
  )
}

/**
 * Run operations in parallel with a concurrency limit
 *
 * @example
 * ```typescript
 * const results = await parallel(
 *   [1, 2, 3, 4, 5],
 *   async (n) => await processItem(n),
 *   { concurrency: 2 }
 * )
 * ```
 */
export async function parallel<T, R>(
  items: T[],
  fn: (item: T, index: number) => Promise<R>,
  options: { concurrency?: number } = {}
): Promise<R[]> {
  const concurrency = options.concurrency || 5
  const results: R[] = []
  const queue = items.map((item, index) => ({ item, index }))

  async function worker() {
    while (queue.length > 0) {
      const task = queue.shift()
      if (task) {
        results[task.index] = await fn(task.item, task.index)
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  await Promise.all(workers)

  return results
}

// ============================================================================
// Assertion Helpers
// ============================================================================

/**
 * Assert that two values are deeply equal
 */
export function assertEquals<T>(actual: T, expected: T, message?: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      message ||
        `Assertion failed: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    )
  }
}

/**
 * Assert that a value is truthy
 */
export function assertTrue(value: any, message?: string): void {
  if (!value) {
    throw new Error(message || `Assertion failed: expected truthy value, got ${value}`)
  }
}

/**
 * Assert that a value is falsy
 */
export function assertFalse(value: any, message?: string): void {
  if (value) {
    throw new Error(message || `Assertion failed: expected falsy value, got ${value}`)
  }
}

/**
 * Assert that an async function throws an error
 */
export async function assertThrows(
  fn: () => Promise<any> | any,
  expectedErrorMessage?: string
): Promise<void> {
  let threw = false
  let error: Error | undefined

  try {
    await fn()
  } catch (e) {
    threw = true
    error = e as Error
  }

  if (!threw) {
    throw new Error('Expected function to throw an error, but it did not')
  }

  if (expectedErrorMessage && error && !error.message.includes(expectedErrorMessage)) {
    throw new Error(
      `Expected error message to include "${expectedErrorMessage}", got "${error.message}"`
    )
  }
}
