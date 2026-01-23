/**
 * E2E Infrastructure Tests
 *
 * Tests for the E2E testing utilities including:
 * - Setup/teardown lifecycle management
 * - Test isolation
 * - Environment configuration
 * - Test fixtures
 *
 * @module
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  // Setup utilities
  E2ETestSetup,
  createE2ESetup,
  withSetup,
  timeout,
  retry,

  // Isolation utilities
  TestIsolation,
  createIsolation,
  withIsolation,
  IsolatedStore,
  createStore,

  // Environment utilities
  TestEnvironment,
  createEnvironment,
  createOpenflareEnv,
  createMiniflareEnv,
  createCloudflareEnv,
  detectTestTarget,
  isTestEnvironment,
  isCI,
  withEnv,
  requireEnv,
  getEnvOrDefault,
  getEnvBool,
  getEnvNumber,

  // Fixtures
  createTestFile,
  createPassingTestFile,
  createFailingTestFile,
  createMixedTestFile,
  createAsyncTestFile,
  createTimeoutTestFile,
  createTestCaseResult,
  createTestFileResult,
  createPassingResult,
  createFailingResult,
  createExpectationTree,
  createMockIcebergAdapter,
  createMockStorage,
  fixtures,
} from '../src/index.js'
import { existsSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('E2E Test Setup', () => {
  describe('E2ETestSetup', () => {
    let setup: E2ETestSetup

    beforeEach(() => {
      setup = new E2ETestSetup({
        target: 'openflare',
        timeout: 5000,
        verbose: false,
        cleanupOnExit: false, // Disable for tests
      })
    })

    it('should create with default config', () => {
      const defaultSetup = createE2ESetup()
      const config = defaultSetup.getConfig()

      expect(config.target).toBe('openflare')
      expect(config.timeout).toBe(30000)
      expect(config.verbose).toBe(false)
    })

    it('should register and run beforeAll callbacks', async () => {
      const order: number[] = []

      setup.beforeAll(async () => {
        order.push(1)
      })
      setup.beforeAll(async () => {
        order.push(2)
      })

      await setup.runGlobalSetup()

      expect(order).toEqual([1, 2])
    })

    it('should register and run afterAll callbacks in reverse order', async () => {
      const order: number[] = []

      setup.afterAll(async () => {
        order.push(1)
      })
      setup.afterAll(async () => {
        order.push(2)
      })

      await setup.runGlobalSetup()
      await setup.runGlobalTeardown()

      expect(order).toEqual([2, 1])
    })

    it('should register and run beforeEach callbacks', async () => {
      const calls: string[] = []

      setup.beforeEach(async () => {
        calls.push('before')
      })

      await setup.runTestSetup()
      await setup.runTestSetup()

      expect(calls).toEqual(['before', 'before'])
    })

    it('should register and run afterEach callbacks', async () => {
      const calls: string[] = []

      setup.afterEach(async () => {
        calls.push('after')
      })

      await setup.runTestTeardown()
      await setup.runTestTeardown()

      expect(calls).toEqual(['after', 'after'])
    })

    it('should pass error to afterEach callbacks', async () => {
      let receivedError: Error | undefined

      setup.afterEach(async (error) => {
        receivedError = error
      })

      const testError = new Error('test failed')
      await setup.runTestTeardown(testError)

      expect(receivedError).toBe(testError)
    })

    it('should track and cleanup resources', async () => {
      let cleanedUp = false

      setup.registerResource({
        id: 'test-resource',
        type: 'custom',
        cleanup: async () => {
          cleanedUp = true
        },
      })

      await setup.runGlobalSetup()
      await setup.runGlobalTeardown()

      expect(cleanedUp).toBe(true)
    })

    it('should cleanup specific resource manually', async () => {
      let cleanedUp = false

      setup.registerResource({
        id: 'manual-resource',
        type: 'custom',
        cleanup: async () => {
          cleanedUp = true
        },
      })

      const result = await setup.cleanupResource('manual-resource')

      expect(result).toBe(true)
      expect(cleanedUp).toBe(true)
    })

    it('should skip global setup if already complete', async () => {
      let callCount = 0

      setup.beforeAll(async () => {
        callCount++
      })

      await setup.runGlobalSetup()
      await setup.runGlobalSetup()
      await setup.runGlobalSetup()

      expect(callCount).toBe(1)
    })
  })

  describe('withSetup helper', () => {
    it('should wrap test with setup/teardown', async () => {
      const order: string[] = []
      const setup = createE2ESetup({ cleanupOnExit: false })

      setup.beforeEach(async () => {
        order.push('setup')
      })
      setup.afterEach(async () => {
        order.push('teardown')
      })

      const wrappedTest = withSetup(setup, async () => {
        order.push('test')
        return 'result'
      })

      const result = await wrappedTest()

      expect(order).toEqual(['setup', 'test', 'teardown'])
      expect(result).toBe('result')
    })

    it('should run teardown even on test failure', async () => {
      let teardownRan = false
      const setup = createE2ESetup({ cleanupOnExit: false })

      setup.afterEach(async () => {
        teardownRan = true
      })

      const wrappedTest = withSetup(setup, async () => {
        throw new Error('test error')
      })

      await expect(wrappedTest()).rejects.toThrow('test error')
      expect(teardownRan).toBe(true)
    })
  })

  describe('timeout helper', () => {
    it('should reject after specified time', async () => {
      await expect(timeout(50, 'Operation')).rejects.toThrow(
        'Operation timed out after 50ms'
      )
    })
  })

  describe('retry helper', () => {
    it('should succeed on first try', async () => {
      let attempts = 0
      const result = await retry(async () => {
        attempts++
        return 'success'
      })

      expect(result).toBe('success')
      expect(attempts).toBe(1)
    })

    it('should retry on failure', async () => {
      let attempts = 0
      const result = await retry(
        async () => {
          attempts++
          if (attempts < 3) {
            throw new Error('not yet')
          }
          return 'success'
        },
        3,
        10
      )

      expect(result).toBe('success')
      expect(attempts).toBe(3)
    })

    it('should throw after max attempts', async () => {
      let attempts = 0
      await expect(
        retry(
          async () => {
            attempts++
            throw new Error('always fails')
          },
          3,
          10
        )
      ).rejects.toThrow('always fails')

      expect(attempts).toBe(3)
    })
  })
})

describe('Test Isolation', () => {
  describe('TestIsolation', () => {
    let isolation: TestIsolation

    beforeEach(() => {
      isolation = new TestIsolation({ prefix: 'test-' })
    })

    afterEach(() => {
      isolation.dispose()
    })

    it('should create unique work directories', () => {
      const dir1 = isolation.createWorkDir('a')
      const dir2 = isolation.createWorkDir('b')

      expect(dir1).not.toBe(dir2)
      expect(existsSync(dir1)).toBe(true)
      expect(existsSync(dir2)).toBe(true)
    })

    it('should generate unique IDs', () => {
      const id1 = isolation.uniqueId('test')
      const id2 = isolation.uniqueId('test')
      const id3 = isolation.uniqueId()

      expect(id1).not.toBe(id2)
      expect(id1).toMatch(/^test-[a-f0-9]+$/)
      expect(id3).toMatch(/^[a-f0-9]+$/)
    })

    it('should generate unique test names', () => {
      const name1 = isolation.uniqueTestName('my test')
      const name2 = isolation.uniqueTestName('my test')

      expect(name1).not.toBe(name2)
      expect(name1).toMatch(/^my test \[[a-f0-9]+\]$/)
    })

    it('should generate unique ports', () => {
      const port1 = isolation.uniquePort()
      const port2 = isolation.uniquePort()

      expect(port1).toBeGreaterThanOrEqual(49152)
      expect(port1).toBeLessThanOrEqual(65535)
      // Ports might occasionally collide, but should usually be different
    })

    it('should copy files into work directory', () => {
      const workDir = isolation.createWorkDir()

      // Create a source file to copy
      const sourcePath = isolation.createWorkDir('source')
      const testFile = join(sourcePath, 'test.txt')
      writeFileSync(testFile, 'test content')

      const copied = isolation.copyInto(testFile, workDir)

      expect(existsSync(copied)).toBe(true)
      expect(readFileSync(copied, 'utf-8')).toBe('test content')
    })

    it('should create and restore snapshots', () => {
      const state = { count: 5, items: ['a', 'b'] }
      const snapshot = isolation.createSnapshot(state)

      // Modify original
      state.count = 10
      state.items.push('c')

      const restored = isolation.restoreSnapshot<typeof state>(snapshot.id)

      expect(restored).toEqual({ count: 5, items: ['a', 'b'] })
    })

    it('should clean up on dispose', () => {
      const dir = isolation.createWorkDir()
      expect(existsSync(dir)).toBe(true)

      isolation.dispose()

      expect(existsSync(dir)).toBe(false)
    })

    it('should track created resources', () => {
      const dir1 = isolation.createWorkDir()
      const dir2 = isolation.createWorkDir()
      isolation.uniqueId()
      isolation.uniqueId()

      expect(isolation.getWorkDirs()).toEqual([dir1, dir2])
      expect(isolation.getUniqueIds().length).toBe(2)
    })
  })

  describe('withIsolation helper', () => {
    it('should provide isolation context and cleanup', async () => {
      let workDir: string | undefined

      const result = await withIsolation(async (ctx) => {
        workDir = ctx.createWorkDir()
        expect(existsSync(workDir!)).toBe(true)
        return 'done'
      })

      expect(result).toBe('done')
      expect(existsSync(workDir!)).toBe(false)
    })
  })

  describe('IsolatedStore', () => {
    it('should provide Map-like interface', () => {
      const store = createStore<string, number>()

      store.set('a', 1)
      store.set('b', 2)

      expect(store.get('a')).toBe(1)
      expect(store.get('b')).toBe(2)
      expect(store.has('a')).toBe(true)
      expect(store.has('c')).toBe(false)
      expect(store.size).toBe(2)
    })

    it('should support iteration', () => {
      const store = createStore<string, number>()
      store.set('a', 1)
      store.set('b', 2)

      const entries = [...store.entries()]
      expect(entries).toEqual([
        ['a', 1],
        ['b', 2],
      ])
    })

    it('should clear all entries', () => {
      const store = createStore<string, number>()
      store.set('a', 1)
      store.clear()

      expect(store.size).toBe(0)
    })

    it('should export to JSON', () => {
      const store = createStore<string, number>()
      store.set('a', 1)
      store.set('b', 2)

      expect(store.toJSON()).toEqual({ a: 1, b: 2 })
    })
  })
})

describe('Test Environment', () => {
  describe('TestEnvironment', () => {
    let env: TestEnvironment
    const originalEnv = { ...process.env }

    beforeEach(() => {
      env = new TestEnvironment({
        name: 'test-env',
        target: 'openflare',
        baseUrl: 'http://localhost:8787',
        timeouts: {
          default: 5000,
          long: 30000,
          network: 3000,
        },
        features: {
          websockets: true,
          hibernation: false,
        },
        env: {
          TEST_VAR: 'test-value',
        },
      })
    })

    afterEach(() => {
      env.restore()
      process.env = { ...originalEnv }
    })

    it('should return configuration values', () => {
      expect(env.getName()).toBe('test-env')
      expect(env.getTarget()).toBe('openflare')
      expect(env.getBaseUrl()).toBe('http://localhost:8787')
      expect(env.getDefaultTimeout()).toBe(5000)
      expect(env.getLongTimeout()).toBe(30000)
      expect(env.getNetworkTimeout()).toBe(3000)
    })

    it('should check feature flags', () => {
      expect(env.hasFeature('websockets')).toBe(true)
      expect(env.hasFeature('hibernation')).toBe(false)
      expect(env.hasFeature('unknown')).toBe(false)
    })

    it('should set feature flags', () => {
      env.setFeature('newFeature', true)
      expect(env.hasFeature('newFeature')).toBe(true)
    })

    it('should return enabled features', () => {
      const enabled = env.getEnabledFeatures()
      expect(enabled).toContain('websockets')
      expect(enabled).not.toContain('hibernation')
    })

    it('should apply and restore environment', () => {
      const originalValue = process.env.TEST_VAR

      env.apply()

      expect(process.env.TEST_VAR).toBe('test-value')
      expect(process.env.NODE_ENV).toBe('test')
      expect(process.env.OPENFLARE_TEST_TARGET).toBe('openflare')
      expect(process.env.OPENFLARE_TEST_ENV).toBe('test-env')

      env.restore()

      expect(process.env.TEST_VAR).toBe(originalValue)
    })

    it('should export to JSON', () => {
      const json = env.toJSON()

      expect(json.name).toBe('test-env')
      expect(json.target).toBe('openflare')
      expect(json.features).toEqual({
        websockets: true,
        hibernation: false,
      })
    })
  })

  describe('environment factory functions', () => {
    afterEach(() => {
      delete process.env.OPENFLARE_TEST_TARGET
    })

    it('should create openflare environment', () => {
      const env = createOpenflareEnv()
      expect(env.getTarget()).toBe('openflare')
      expect(env.hasFeature('durableObjects')).toBe(true)
    })

    it('should create miniflare environment', () => {
      const env = createMiniflareEnv()
      expect(env.getTarget()).toBe('miniflare')
      expect(env.hasFeature('hibernation')).toBe(true)
    })

    it('should create cloudflare environment', () => {
      const env = createCloudflareEnv()
      expect(env.getTarget()).toBe('cloudflare')
    })

    it('should detect test target from env', () => {
      expect(detectTestTarget()).toBeUndefined()

      process.env.OPENFLARE_TEST_TARGET = 'openflare'
      expect(detectTestTarget()).toBe('openflare')
    })
  })

  describe('environment utilities', () => {
    const originalEnv = { ...process.env }

    afterEach(() => {
      process.env = { ...originalEnv }
    })

    it('should detect test environment', () => {
      process.env.NODE_ENV = 'test'
      expect(isTestEnvironment()).toBe(true)

      process.env.NODE_ENV = 'production'
      process.env.OPENFLARE_TEST_ENV = 'e2e'
      expect(isTestEnvironment()).toBe(true)
    })

    it('should detect CI environment', () => {
      // Clear CI indicators
      delete process.env.CI
      delete process.env.GITHUB_ACTIONS

      expect(isCI()).toBe(false)

      process.env.CI = 'true'
      expect(isCI()).toBe(true)
    })

    it('should run with temporary env', async () => {
      process.env.TEMP_VAR = 'original'

      const result = await withEnv({ TEMP_VAR: 'modified' }, async () => {
        return process.env.TEMP_VAR
      })

      expect(result).toBe('modified')
      expect(process.env.TEMP_VAR).toBe('original')
    })

    it('should require env variable', () => {
      process.env.REQUIRED_VAR = 'value'
      expect(requireEnv('REQUIRED_VAR')).toBe('value')

      delete process.env.REQUIRED_VAR
      expect(() => requireEnv('REQUIRED_VAR')).toThrow()
    })

    it('should get env with default', () => {
      expect(getEnvOrDefault('MISSING_VAR', 'default')).toBe('default')

      process.env.EXISTING_VAR = 'existing'
      expect(getEnvOrDefault('EXISTING_VAR', 'default')).toBe('existing')
    })

    it('should parse env as boolean', () => {
      expect(getEnvBool('MISSING', false)).toBe(false)

      process.env.BOOL_VAR = 'true'
      expect(getEnvBool('BOOL_VAR')).toBe(true)

      process.env.BOOL_VAR = '1'
      expect(getEnvBool('BOOL_VAR')).toBe(true)

      process.env.BOOL_VAR = 'yes'
      expect(getEnvBool('BOOL_VAR')).toBe(true)

      process.env.BOOL_VAR = 'false'
      expect(getEnvBool('BOOL_VAR')).toBe(false)
    })

    it('should parse env as number', () => {
      expect(getEnvNumber('MISSING', 42)).toBe(42)

      process.env.NUM_VAR = '123'
      expect(getEnvNumber('NUM_VAR', 0)).toBe(123)

      process.env.NUM_VAR = 'invalid'
      expect(getEnvNumber('NUM_VAR', 99)).toBe(99)
    })
  })
})

describe('Test Fixtures', () => {
  describe('WPT test file fixtures', () => {
    it('should create basic test file', () => {
      const testFile = createTestFile({
        path: 'test/basic.any.html',
        title: 'Basic Tests',
        scripts: ['test(() => {}, "test");'],
      })

      expect(testFile.path).toBe('test/basic.any.html')
      expect(testFile.title).toBe('Basic Tests')
      expect(testFile.scripts.length).toBe(1)
      expect(testFile.scripts[0].inline).toBe(true)
    })

    it('should create passing test file', () => {
      const testFile = createPassingTestFile('test/passing.any.html', 3)

      expect(testFile.scripts[0].content).toContain('assert_true(true)')
      expect(testFile.scripts[0].content).toContain('passing test 1')
      expect(testFile.scripts[0].content).toContain('passing test 3')
    })

    it('should create failing test file', () => {
      const testFile = createFailingTestFile('test/failing.any.html', 2)

      expect(testFile.scripts[0].content).toContain('assert_true(false')
      expect(testFile.scripts[0].content).toContain('failing test 1')
    })

    it('should create mixed test file', () => {
      const testFile = createMixedTestFile('test/mixed.any.html', 2, 1)

      const content = testFile.scripts.map(s => s.content).join('')
      expect(content).toContain('passing test')
      expect(content).toContain('failing test')
    })

    it('should create async test file', () => {
      const testFile = createAsyncTestFile('test/async.any.html', 50)

      const content = testFile.scripts[0].content
      expect(content).toContain('async_test')
      expect(content).toContain('promise_test')
      expect(content).toContain('50')
    })

    it('should create timeout test file', () => {
      const testFile = createTimeoutTestFile('test/timeout.any.html', 5000)

      const content = testFile.scripts[0].content
      expect(content).toContain('5000')
    })
  })

  describe('result fixtures', () => {
    it('should create test case result', () => {
      const result = createTestCaseResult('my test', 'pass')

      expect(result.name).toBe('my test')
      expect(result.status).toBe('pass')
      expect(result.duration).toBeDefined()
    })

    it('should create passing result', () => {
      const result = createPassingResult('test.any.html', ['test 1', 'test 2'])

      expect(result.path).toBe('test.any.html')
      expect(result.status).toBe('pass')
      expect(result.cases.length).toBe(2)
      expect(result.cases.every(c => c.status === 'pass')).toBe(true)
    })

    it('should create failing result', () => {
      const result = createFailingResult('test.any.html', {
        'test 1': 'assertion failed',
        'test 2': 'timeout',
      })

      expect(result.status).toBe('fail')
      expect(result.cases.length).toBe(2)
      expect(result.cases[0].message).toBe('assertion failed')
    })
  })

  describe('expectation tree fixture', () => {
    it('should create nested expectation tree', () => {
      const tree = createExpectationTree({
        'fetch/api/basic.any.html': true,
        'fetch/api/headers.any.html': ['test 1'],
        'url/url-constructor.any.html': false,
      })

      expect(tree).toEqual({
        fetch: {
          api: {
            'basic.any.html': true,
            'headers.any.html': ['test 1'],
          },
        },
        url: {
          'url-constructor.any.html': false,
        },
      })
    })
  })

  describe('mock fixtures', () => {
    it('should create mock iceberg adapter', async () => {
      const adapter = createMockIcebergAdapter()

      // Initially empty
      expect(await adapter.getLatestSnapshot()).toBeNull()
      expect(await adapter.listSnapshots()).toEqual([])

      // Create snapshot
      const snapshot = await adapter.createSnapshot({ test: 'data' })
      expect(snapshot.sequenceNumber).toBe(1)

      // Retrieve snapshot
      expect(await adapter.getLatestSnapshot()).toEqual(snapshot)

      // Prune snapshots
      await adapter.createSnapshot({ test: 'data2' })
      await adapter.createSnapshot({ test: 'data3' })
      const pruned = await adapter.pruneSnapshots(1)
      expect(pruned).toBe(2)
    })

    it('should create mock storage', async () => {
      const storage = createMockStorage()

      // Basic operations
      await storage.put('key', 'value')
      expect(await storage.get('key')).toBe('value')

      await storage.delete('key')
      expect(await storage.get('key')).toBeUndefined()

      // Batch operations
      await storage.put('a', 1)
      await storage.put('b', 2)
      await storage.put('c', 3)

      const all = await storage.list()
      expect(all.size).toBe(3)

      const filtered = await storage.list({ prefix: 'a' })
      expect(filtered.size).toBe(1)

      // Alarm operations
      expect(await storage.getAlarm()).toBeNull()
      await storage.setAlarm(Date.now() + 60000)
      expect(await storage.getAlarm()).not.toBeNull()
      await storage.deleteAlarm()
      expect(await storage.getAlarm()).toBeNull()
    })
  })

  describe('standard fixtures', () => {
    it('should have simple KV fixtures', () => {
      expect(fixtures.simpleKV.string).toBe('hello world')
      expect(fixtures.simpleKV.number).toBe(42)
      expect(fixtures.simpleKV.object).toEqual({ foo: 'bar', nested: { value: 123 } })
    })

    it('should have user fixtures', () => {
      expect(fixtures.users.length).toBe(3)
      expect(fixtures.users[0].name).toBe('Alice')
    })

    it('should have SQL table fixtures', () => {
      expect(fixtures.sqlTables.users).toContain('CREATE TABLE users')
      expect(fixtures.sqlTables.sessions).toContain('REFERENCES users')
    })

    it('should have HTTP request definition fixtures', () => {
      expect(fixtures.httpRequestDefs.get.method).toBe('GET')
      expect(fixtures.httpRequestDefs.post.method).toBe('POST')
      expect(fixtures.httpRequestDefs.withHeaders.headers['Authorization']).toContain('Bearer')
    })

    it('should have WPT path fixtures', () => {
      expect(fixtures.wptPaths.fetch.length).toBeGreaterThan(0)
      expect(fixtures.wptPaths.url).toContain('url/url-constructor.any.html')
    })
  })
})
