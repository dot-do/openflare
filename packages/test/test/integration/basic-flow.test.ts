/**
 * Basic Integration Test - Verify infrastructure works
 *
 * This is a minimal test to verify that the integration test infrastructure
 * (TestRuntime, TestContext, helpers) is properly set up and working.
 *
 * @module
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TestRuntime } from '../../src/integration/test-runtime.js'
import { TestContext, createTestContext } from '../../src/integration/test-context.js'

describe('Integration Test Infrastructure', () => {
  let runtime: TestRuntime
  let ctx: TestContext

  beforeEach(async () => {
    runtime = new TestRuntime({ debug: false })
    await runtime.initialize()
    ctx = new TestContext(runtime)
  })

  afterEach(async () => {
    await runtime.cleanup()
  })

  describe('TestRuntime', () => {
    it('should initialize successfully', () => {
      expect(runtime).toBeDefined()
      expect(runtime.getRuntime()).toBeDefined()
    })

    it('should provide mock KV namespace', async () => {
      const kv = runtime.getKVNamespace('test-kv')
      expect(kv).toBeDefined()

      // Test basic operations
      await kv.put('key1', 'value1')
      const value = await kv.get('key1')
      expect(value).toBe('value1')
    })

    it('should provide mock R2 bucket', async () => {
      const r2 = runtime.getR2Bucket('test-bucket')
      expect(r2).toBeDefined()

      // Test basic operations
      await r2.put('file.txt', 'content')
      const content = await r2.get('file.txt')
      expect(content).toBe('content')
    })

    it('should provide mock D1 database', () => {
      const d1 = runtime.getD1Database('test-db')
      expect(d1).toBeDefined()
      expect(d1.prepare).toBeDefined()
    })
  })

  describe('TestContext', () => {
    it('should provide access to runtime', () => {
      const rt = ctx.getRuntime()
      expect(rt).toBeDefined()
    })

    it('should provide KV namespace via context', async () => {
      const kv = ctx.kv('ctx-kv')
      expect(kv).toBeDefined()

      await kv.put('test', 'data')
      const value = await kv.get('test')
      expect(value).toBe('data')
    })

    it('should provide R2 bucket via context', async () => {
      const r2 = ctx.r2('ctx-bucket')
      expect(r2).toBeDefined()

      await r2.put('doc.pdf', Buffer.from('pdf content'))
      const doc = await r2.get('doc.pdf')
      expect(doc).toBeDefined()
    })

    it('should provide D1 database via context', () => {
      const d1 = ctx.d1('ctx-db')
      expect(d1).toBeDefined()
    })
  })

  describe('Storage Operations', () => {
    it('should support multiple KV namespaces', async () => {
      const kv1 = ctx.kv('namespace1')
      const kv2 = ctx.kv('namespace2')

      await kv1.put('shared-key', 'value1')
      await kv2.put('shared-key', 'value2')

      const val1 = await kv1.get('shared-key')
      const val2 = await kv2.get('shared-key')

      expect(val1).toBe('value1')
      expect(val2).toBe('value2')
    })

    it('should list keys with prefix', async () => {
      const kv = ctx.kv('list-test')

      await kv.put('app:config:theme', 'dark')
      await kv.put('app:config:lang', 'en')
      await kv.put('app:data:cache', 'cached')

      const configKeys = await kv.list('app:config:')
      expect(configKeys).toHaveLength(2)
      expect(configKeys).toContain('app:config:theme')
      expect(configKeys).toContain('app:config:lang')
    })

    it('should delete keys', async () => {
      const kv = ctx.kv('delete-test')

      await kv.put('temp', 'temporary data')
      let value = await kv.get('temp')
      expect(value).toBe('temporary data')

      await kv.delete('temp')
      value = await kv.get('temp')
      expect(value).toBeUndefined()
    })

    it('should clear all data', async () => {
      const kv = ctx.kv('clear-test')

      await kv.put('key1', 'value1')
      await kv.put('key2', 'value2')

      await kv.clear()

      const val1 = await kv.get('key1')
      const val2 = await kv.get('key2')
      expect(val1).toBeUndefined()
      expect(val2).toBeUndefined()
    })
  })

  describe('Factory Functions', () => {
    it('should create test context with helper', async () => {
      const testCtx = await createTestContext({ debug: false })
      expect(testCtx).toBeDefined()

      const kv = testCtx.kv('factory-kv')
      await kv.put('test', 'factory')
      const value = await kv.get('test')
      expect(value).toBe('factory')

      await testCtx.cleanup()
    })
  })
})
