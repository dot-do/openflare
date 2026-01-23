/**
 * Test Fixtures
 *
 * Provides reusable test fixtures for common testing patterns:
 * - Pre-defined test data
 * - Mock implementations
 * - Test file generation
 * - WPT test file fixtures
 *
 * @module
 */

import type { WPTTestFile, WPTScript } from '../harness/index.js'
import type { TestFileResult, TestCaseResult, ExpectationTree } from '../expectations/index.js'

/**
 * Creates a simple WPT test file fixture.
 *
 * @param options - Test file options
 * @returns WPTTestFile fixture
 *
 * @example
 * ```ts
 * const testFile = createTestFile({
 *   path: 'fetch/basic.any.html',
 *   title: 'Basic Fetch Tests',
 *   scripts: [
 *     `test(() => assert_true(true), "simple test");`
 *   ],
 * })
 * ```
 */
export function createTestFile(options: {
  path: string
  title?: string
  scripts?: string[]
  timeout?: 'default' | 'long'
  metadata?: Record<string, string>
}): WPTTestFile {
  const scripts: WPTScript[] = (options.scripts ?? []).map(content => ({
    content,
    inline: true,
  }))

  return {
    path: options.path,
    title: options.title ?? options.path.split('/').pop()?.replace('.any.html', '') ?? 'Test',
    scripts,
    timeout: options.timeout ?? 'default',
    metadata: options.metadata ?? {},
  }
}

/**
 * Creates a WPT test file with passing tests.
 *
 * @param path - Test file path
 * @param testCount - Number of tests to generate (default: 3)
 * @returns WPTTestFile with passing tests
 */
export function createPassingTestFile(path: string, testCount: number = 3): WPTTestFile {
  const scripts = Array.from({ length: testCount }, (_, i) =>
    `test(() => assert_true(true), "passing test ${i + 1}");`
  ).join('\n')

  return createTestFile({
    path,
    title: `Passing Tests (${testCount})`,
    scripts: [scripts],
  })
}

/**
 * Creates a WPT test file with failing tests.
 *
 * @param path - Test file path
 * @param testCount - Number of tests to generate (default: 3)
 * @returns WPTTestFile with failing tests
 */
export function createFailingTestFile(path: string, testCount: number = 3): WPTTestFile {
  const scripts = Array.from({ length: testCount }, (_, i) =>
    `test(() => assert_true(false, "intentional failure"), "failing test ${i + 1}");`
  ).join('\n')

  return createTestFile({
    path,
    title: `Failing Tests (${testCount})`,
    scripts: [scripts],
  })
}

/**
 * Creates a WPT test file with mixed pass/fail results.
 *
 * @param path - Test file path
 * @param passCount - Number of passing tests
 * @param failCount - Number of failing tests
 * @returns WPTTestFile with mixed results
 */
export function createMixedTestFile(
  path: string,
  passCount: number = 2,
  failCount: number = 1
): WPTTestFile {
  const passScripts = Array.from({ length: passCount }, (_, i) =>
    `test(() => assert_true(true), "passing test ${i + 1}");`
  )
  const failScripts = Array.from({ length: failCount }, (_, i) =>
    `test(() => assert_true(false), "failing test ${i + 1}");`
  )

  return createTestFile({
    path,
    title: `Mixed Tests (${passCount} pass, ${failCount} fail)`,
    scripts: [...passScripts, ...failScripts],
  })
}

/**
 * Creates a WPT test file with async tests.
 *
 * @param path - Test file path
 * @param delayMs - Delay in milliseconds for async operations
 * @returns WPTTestFile with async tests
 */
export function createAsyncTestFile(path: string, delayMs: number = 10): WPTTestFile {
  const scripts = `
    async_test(function(t) {
      setTimeout(t.done, ${delayMs});
    }, "async callback test");

    promise_test(async () => {
      await new Promise(r => setTimeout(r, ${delayMs}));
      assert_true(true);
    }, "promise test");
  `

  return createTestFile({
    path,
    title: 'Async Tests',
    scripts: [scripts],
  })
}

/**
 * Creates a WPT test file that times out.
 *
 * @param path - Test file path
 * @param delayMs - Delay that exceeds timeout (default: 10000)
 * @returns WPTTestFile with timeout test
 */
export function createTimeoutTestFile(path: string, delayMs: number = 10000): WPTTestFile {
  const scripts = `
    promise_test(async () => {
      await new Promise(r => setTimeout(r, ${delayMs}));
    }, "very slow test");
  `

  return createTestFile({
    path,
    title: 'Timeout Test',
    scripts: [scripts],
    timeout: 'default',
  })
}

/**
 * Creates a test case result fixture.
 *
 * @param name - Test case name
 * @param status - Test status
 * @param message - Optional message
 * @returns TestCaseResult fixture
 */
export function createTestCaseResult(
  name: string,
  status: 'pass' | 'fail' | 'skip' | 'timeout',
  message?: string
): TestCaseResult {
  return {
    name,
    status,
    message,
    duration: Math.floor(Math.random() * 100),
  }
}

/**
 * Creates a test file result fixture.
 *
 * @param options - Result options
 * @returns TestFileResult fixture
 */
export function createTestFileResult(options: {
  path: string
  status?: 'pass' | 'fail' | 'error'
  cases?: TestCaseResult[]
  harnessError?: string
}): TestFileResult {
  return {
    path: options.path,
    status: options.status ?? 'pass',
    cases: options.cases ?? [],
    harnessError: options.harnessError,
    duration: Math.floor(Math.random() * 1000),
  }
}

/**
 * Creates a passing test file result.
 *
 * @param path - Test file path
 * @param testNames - Names of passing tests
 * @returns TestFileResult with all passing tests
 */
export function createPassingResult(path: string, testNames: string[]): TestFileResult {
  return createTestFileResult({
    path,
    status: 'pass',
    cases: testNames.map(name => createTestCaseResult(name, 'pass')),
  })
}

/**
 * Creates a failing test file result.
 *
 * @param path - Test file path
 * @param failures - Map of test name to failure message
 * @returns TestFileResult with failures
 */
export function createFailingResult(
  path: string,
  failures: Record<string, string>
): TestFileResult {
  return createTestFileResult({
    path,
    status: 'fail',
    cases: Object.entries(failures).map(([name, message]) =>
      createTestCaseResult(name, 'fail', message)
    ),
  })
}

/**
 * Creates an expectation tree fixture.
 *
 * @param expectations - Map of paths to expectation values
 * @returns ExpectationTree fixture
 */
export function createExpectationTree(
  expectations: Record<string, boolean | string[]>
): ExpectationTree {
  const tree: ExpectationTree = {}

  for (const [path, value] of Object.entries(expectations)) {
    const parts = path.split('/')
    const filename = parts.pop()!

    let current = tree
    for (const part of parts) {
      if (!(part in current) || typeof current[part] !== 'object' || Array.isArray(current[part])) {
        current[part] = {}
      }
      current = current[part] as ExpectationTree
    }

    current[filename] = value
  }

  return tree
}

/**
 * Standard test data fixtures.
 */
export interface TestFixtures {
  simpleKV: {
    string: string
    number: number
    boolean: boolean
    null: null
    object: { foo: string; nested: { value: number } }
    array: (number | string | { five: number })[]
  }
  users: Array<{ id: string; name: string; email: string; active: boolean }>
  sqlTables: {
    users: string
    sessions: string
    logs: string
  }
  httpRequestDefs: {
    get: { url: string; method: string }
    post: { url: string; method: string; headers: Record<string, string>; body: string }
    withHeaders: { url: string; method: string; headers: Record<string, string> }
  }
  wptPaths: {
    fetch: string[]
    url: string[]
    streams: string[]
    encoding: string[]
    crypto: string[]
  }
}

export const fixtures: TestFixtures = {
  /**
   * Simple key-value pairs for storage tests.
   */
  simpleKV: {
    string: 'hello world',
    number: 42,
    boolean: true,
    null: null,
    object: { foo: 'bar', nested: { value: 123 } },
    array: [1, 2, 3, 'four', { five: 5 }],
  },

  /**
   * User data for CRUD tests.
   */
  users: [
    { id: 'user-1', name: 'Alice', email: 'alice@example.com', active: true },
    { id: 'user-2', name: 'Bob', email: 'bob@example.com', active: true },
    { id: 'user-3', name: 'Charlie', email: 'charlie@example.com', active: false },
  ],

  /**
   * SQL table definitions for database tests.
   */
  sqlTables: {
    users: `CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      active INTEGER DEFAULT 1
    )`,
    sessions: `CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      token TEXT NOT NULL,
      expires_at INTEGER
    )`,
    logs: `CREATE TABLE logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      timestamp INTEGER DEFAULT (unixepoch())
    )`,
  },

  /**
   * HTTP request definitions (use to create Request objects).
   */
  httpRequestDefs: {
    get: { url: 'https://example.com/api/data', method: 'GET' },
    post: {
      url: 'https://example.com/api/data',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'value' }),
    },
    withHeaders: {
      url: 'https://example.com/api/data',
      method: 'GET',
      headers: {
        'Authorization': 'Bearer test-token',
        'X-Custom-Header': 'custom-value',
      },
    },
  },

  /**
   * WPT test paths for standard test suites.
   */
  wptPaths: {
    fetch: [
      'fetch/api/basic.any.html',
      'fetch/api/headers.any.html',
      'fetch/api/cors.any.html',
    ],
    url: [
      'url/url-constructor.any.html',
      'url/url-searchparams.any.html',
    ],
    streams: [
      'streams/readable/basic.any.html',
      'streams/writable/basic.any.html',
    ],
    encoding: [
      'encoding/textdecoder-streaming.any.html',
      'encoding/textencoder.any.html',
    ],
    crypto: [
      'crypto/subtle/digest.any.html',
    ],
  },
}

/**
 * Creates a mock IcebergAdapter for testing.
 *
 * @returns Mock IcebergAdapter implementation
 */
export function createMockIcebergAdapter() {
  const snapshots: Map<string, unknown> = new Map()
  let sequenceNumber = 0

  return {
    getLatestSnapshot: async () => {
      const entries = [...snapshots.entries()]
      return entries.length > 0 ? entries[entries.length - 1][1] : null
    },
    getSnapshot: async (id: string) => {
      return snapshots.get(id) ?? null
    },
    listSnapshots: async () => {
      return [...snapshots.values()]
    },
    createSnapshot: async (data: unknown) => {
      sequenceNumber++
      const snapshotId = `snapshot-${sequenceNumber}`
      const snapshot = {
        sequenceNumber,
        snapshotId,
        timestamp: new Date(),
        data,
        manifests: [],
        summary: { operation: 'append', addedDataFiles: 0, addedRecords: 0 },
      }
      snapshots.set(snapshotId, snapshot)
      return snapshot
    },
    loadSnapshotData: async (id: string) => {
      const snapshot = snapshots.get(id) as { data?: unknown } | undefined
      return snapshot?.data ?? new Uint8Array()
    },
    pruneSnapshots: async (keepCount: number) => {
      const entries = [...snapshots.entries()]
      const toRemove = entries.slice(0, Math.max(0, entries.length - keepCount))
      for (const [id] of toRemove) {
        snapshots.delete(id)
      }
      return toRemove.length
    },
    _getSnapshots: () => snapshots, // For testing
    _reset: () => {
      snapshots.clear()
      sequenceNumber = 0
    },
  }
}

/**
 * Creates a mock DurableObjectStorage for testing.
 *
 * @returns Mock DurableObjectStorage implementation
 */
export function createMockStorage() {
  const store: Map<string, unknown> = new Map()
  let alarm: number | null = null

  return {
    get: async <T = unknown>(key: string | string[]): Promise<T | Map<string, T>> => {
      if (Array.isArray(key)) {
        const result = new Map<string, T>()
        for (const k of key) {
          if (store.has(k)) {
            result.set(k, store.get(k) as T)
          }
        }
        return result
      }
      return store.get(key) as T
    },
    put: async (key: string | Map<string, unknown>, value?: unknown) => {
      if (key instanceof Map) {
        for (const [k, v] of key) {
          store.set(k, v)
        }
      } else if (typeof key === 'object' && value === undefined) {
        for (const [k, v] of Object.entries(key)) {
          store.set(k, v)
        }
      } else {
        store.set(key as string, value)
      }
    },
    delete: async (key: string | string[]): Promise<boolean | number> => {
      if (Array.isArray(key)) {
        let count = 0
        for (const k of key) {
          if (store.delete(k)) count++
        }
        return count
      }
      return store.delete(key)
    },
    deleteAll: async () => {
      store.clear()
    },
    list: async (options?: { prefix?: string; limit?: number; start?: string; end?: string; reverse?: boolean }) => {
      let entries = [...store.entries()]

      if (options?.prefix) {
        entries = entries.filter(([k]) => k.startsWith(options.prefix!))
      }
      if (options?.start) {
        entries = entries.filter(([k]) => k >= options.start!)
      }
      if (options?.end) {
        entries = entries.filter(([k]) => k < options.end!)
      }

      entries.sort((a, b) => a[0].localeCompare(b[0]))

      if (options?.reverse) {
        entries.reverse()
      }
      if (options?.limit) {
        entries = entries.slice(0, options.limit)
      }

      return new Map(entries)
    },
    transaction: async <T>(closure: (txn: unknown) => Promise<T>): Promise<T> => {
      // Simple mock - no real transaction support
      return await closure({
        get: async (k: string) => store.get(k),
        put: async (k: string, v: unknown) => store.set(k, v),
        delete: async (k: string) => store.delete(k),
      })
    },
    getAlarm: async () => alarm,
    setAlarm: async (time: Date | number) => {
      alarm = time instanceof Date ? time.getTime() : time
    },
    deleteAlarm: async () => {
      alarm = null
    },
    sync: async () => {},
    sql: {
      exec: async () => ({ results: [], changes: 0 }),
    },
    _getStore: () => store,
    _reset: () => {
      store.clear()
      alarm = null
    },
  }
}
