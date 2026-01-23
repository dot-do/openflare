/**
 * Integration test utilities for OpenFlare
 *
 * This module provides infrastructure for cross-package integration testing:
 * - TestRuntime: Spins up full OpenFlare stack
 * - TestContext: Unified access to all packages
 * - Helpers: Common testing utilities
 *
 * @example Basic usage
 * ```typescript
 * import { createTestContext } from '@openflare/test/integration'
 *
 * const ctx = await createTestContext({ debug: true })
 *
 * try {
 *   // Create a DO instance
 *   const counter = await ctx.createDO('Counter', 'counter-1')
 *
 *   // Access storage
 *   const kv = ctx.kv('MY_KV')
 *   await kv.put('key', 'value')
 *
 *   // Make HTTP requests
 *   const response = await ctx.fetch('/api/workers')
 * } finally {
 *   await ctx.cleanup()
 * }
 * ```
 *
 * @example Using with vitest
 * ```typescript
 * import { describe, it, expect, beforeEach, afterEach } from 'vitest'
 * import { createTestContext, type TestContext } from '@openflare/test/integration'
 *
 * describe('API -> Runtime -> DO flow', () => {
 *   let ctx: TestContext
 *
 *   beforeEach(async () => {
 *     ctx = await createTestContext()
 *   })
 *
 *   afterEach(async () => {
 *     await ctx.cleanup()
 *   })
 *
 *   it('should create and access DO via API', async () => {
 *     const response = await ctx.fetch('/api/do/Counter/counter-1')
 *     expect(response.ok).toBe(true)
 *   })
 * })
 * ```
 *
 * @module integration
 */

// ============================================================================
// Core Classes
// ============================================================================

export {
  TestRuntime,
  createTestRuntime,
  type TestRuntimeConfig,
  type MockStorage,
} from './test-runtime.js'

export {
  TestContext,
  DOStub,
  createTestContext,
} from './test-context.js'

// ============================================================================
// Helper Functions
// ============================================================================

export {
  // DO helpers
  createDOs,
  waitForDOState,
  withDO,
  // HTTP helpers
  postJSON,
  getJSON,
  assertStatus,
  assertOk,
  // Storage helpers
  populateKV,
  assertKVEquals,
  assertKVExists,
  clearStorage,
  // Async utilities
  sleep,
  waitFor,
  retry,
  parallel,
  // Assertion helpers
  assertEquals,
  assertTrue,
  assertFalse,
  assertThrows,
} from './helpers.js'
