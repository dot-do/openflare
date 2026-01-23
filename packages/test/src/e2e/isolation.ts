/**
 * Test Isolation Utilities
 *
 * Provides mechanisms for isolating tests from each other:
 * - Isolated file system operations
 * - Unique identifiers per test
 * - State snapshots and restoration
 * - Mock isolation
 *
 * @module
 */

import { mkdtempSync, rmSync, mkdirSync, existsSync, copyFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'

/**
 * Options for creating an isolated test context.
 */
export interface IsolationOptions {
  /** Prefix for temporary directories (default: 'openflare-test-') */
  prefix?: string
  /** Whether to clean up on dispose (default: true) */
  cleanup?: boolean
  /** Files or directories to copy into the isolated context */
  copyFrom?: string[]
}

/**
 * Represents a snapshot of state that can be restored.
 */
export interface StateSnapshot<T> {
  /** Unique identifier for this snapshot */
  id: string
  /** Timestamp when snapshot was taken */
  timestamp: number
  /** The captured state */
  state: T
}

/**
 * Manages isolated test context with temporary directories and unique IDs.
 *
 * Provides isolation between tests to prevent:
 * - File system conflicts
 * - State leakage between tests
 * - Non-deterministic test behavior
 *
 * @example
 * ```ts
 * const isolation = new TestIsolation({ prefix: 'my-test-' })
 *
 * // Create an isolated working directory
 * const workDir = isolation.createWorkDir()
 *
 * // Create files in isolation
 * const configPath = join(workDir, 'config.json')
 * writeFileSync(configPath, JSON.stringify({ key: 'value' }))
 *
 * // Clean up when done
 * await isolation.dispose()
 * ```
 */
export class TestIsolation {
  private prefix: string
  private cleanup: boolean
  private workDirs: string[] = []
  private uniqueIds: Set<string> = new Set()
  private snapshots: Map<string, StateSnapshot<unknown>> = new Map()

  /**
   * Creates a new test isolation context.
   *
   * @param options - Configuration options
   */
  constructor(options: IsolationOptions = {}) {
    this.prefix = options.prefix ?? 'openflare-test-'
    this.cleanup = options.cleanup ?? true

    // Copy initial files if specified
    if (options.copyFrom && options.copyFrom.length > 0) {
      const workDir = this.createWorkDir()
      for (const source of options.copyFrom) {
        this.copyInto(source, workDir)
      }
    }
  }

  /**
   * Creates a new isolated temporary working directory.
   *
   * The directory is unique to this test run and will be cleaned up
   * when `dispose()` is called (unless cleanup is disabled).
   *
   * @param suffix - Optional suffix for the directory name
   * @returns Absolute path to the created directory
   *
   * @example
   * ```ts
   * const workDir = isolation.createWorkDir('db-test')
   * // workDir: /tmp/openflare-test-abc123-db-test
   * ```
   */
  createWorkDir(suffix?: string): string {
    const dirName = suffix ? `${this.prefix}${suffix}-` : this.prefix
    const workDir = mkdtempSync(join(tmpdir(), dirName))
    this.workDirs.push(workDir)
    return workDir
  }

  /**
   * Generates a unique identifier for test data.
   *
   * Useful for creating unique keys, IDs, or names that won't conflict
   * between parallel tests or test runs.
   *
   * @param prefix - Optional prefix for the ID
   * @returns Unique identifier string
   *
   * @example
   * ```ts
   * const userId = isolation.uniqueId('user')
   * // userId: 'user-abc123def456'
   * ```
   */
  uniqueId(prefix?: string): string {
    const uuid = randomUUID().replace(/-/g, '').slice(0, 12)
    const id = prefix ? `${prefix}-${uuid}` : uuid
    this.uniqueIds.add(id)
    return id
  }

  /**
   * Generates a unique test name/description.
   *
   * Useful for creating unique test case names to avoid collisions
   * in test results or fixtures.
   *
   * @param baseName - Base name for the test
   * @returns Unique test name
   */
  uniqueTestName(baseName: string): string {
    return `${baseName} [${this.uniqueId()}]`
  }

  /**
   * Creates a unique port number for network tests.
   *
   * Returns a port in the ephemeral range (49152-65535) to avoid
   * conflicts with well-known services.
   *
   * @returns A unique port number
   */
  uniquePort(): number {
    // Use ephemeral port range
    const minPort = 49152
    const maxPort = 65535
    return minPort + Math.floor(Math.random() * (maxPort - minPort))
  }

  /**
   * Copies a file or directory into an isolated work directory.
   *
   * @param source - Path to source file or directory
   * @param targetDir - Target directory (must be a work dir created by this instance)
   * @returns Path to the copied file/directory in the target
   */
  copyInto(source: string, targetDir: string): string {
    if (!this.workDirs.includes(targetDir)) {
      throw new Error('Target directory must be created by this TestIsolation instance')
    }

    const targetPath = join(targetDir, basename(source))

    if (!existsSync(source)) {
      throw new Error(`Source path does not exist: ${source}`)
    }

    const stats = statSync(source)
    if (stats.isDirectory()) {
      this.copyDirRecursive(source, targetPath)
    } else {
      const targetParent = dirname(targetPath)
      if (!existsSync(targetParent)) {
        mkdirSync(targetParent, { recursive: true })
      }
      copyFileSync(source, targetPath)
    }

    return targetPath
  }

  /**
   * Creates a snapshot of the current state.
   *
   * @param state - The state to snapshot
   * @param id - Optional ID for the snapshot (auto-generated if not provided)
   * @returns The created snapshot
   */
  createSnapshot<T>(state: T, id?: string): StateSnapshot<T> {
    const snapshotId = id ?? this.uniqueId('snapshot')
    const snapshot: StateSnapshot<T> = {
      id: snapshotId,
      timestamp: Date.now(),
      state: structuredClone(state),
    }
    this.snapshots.set(snapshotId, snapshot as StateSnapshot<unknown>)
    return snapshot
  }

  /**
   * Retrieves a previously created snapshot.
   *
   * @param id - The snapshot ID
   * @returns The snapshot, or undefined if not found
   */
  getSnapshot<T>(id: string): StateSnapshot<T> | undefined {
    return this.snapshots.get(id) as StateSnapshot<T> | undefined
  }

  /**
   * Restores state from a snapshot.
   *
   * @param id - The snapshot ID
   * @returns The restored state, or undefined if snapshot not found
   */
  restoreSnapshot<T>(id: string): T | undefined {
    const snapshot = this.getSnapshot<T>(id)
    if (snapshot) {
      return structuredClone(snapshot.state)
    }
    return undefined
  }

  /**
   * Lists all work directories created by this isolation context.
   *
   * @returns Array of work directory paths
   */
  getWorkDirs(): string[] {
    return [...this.workDirs]
  }

  /**
   * Lists all unique IDs generated by this isolation context.
   *
   * @returns Array of unique IDs
   */
  getUniqueIds(): string[] {
    return [...this.uniqueIds]
  }

  /**
   * Cleans up all resources created by this isolation context.
   *
   * Removes temporary directories and clears internal state.
   * Safe to call multiple times.
   */
  dispose(): void {
    if (!this.cleanup) {
      return
    }

    for (const workDir of this.workDirs) {
      try {
        if (existsSync(workDir)) {
          rmSync(workDir, { recursive: true, force: true })
        }
      } catch (error) {
        console.log(JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'warn',
          service: 'openflare-test',
          component: 'IsolationContext',
          message: 'Failed to clean up work directory',
          workDir,
          error: error instanceof Error ? error.message : String(error),
        }))
      }
    }

    this.workDirs = []
    this.uniqueIds.clear()
    this.snapshots.clear()
  }

  /**
   * Recursively copies a directory.
   * @internal
   */
  private copyDirRecursive(source: string, target: string): void {
    if (!existsSync(target)) {
      mkdirSync(target, { recursive: true })
    }

    const entries = readdirSync(source, { withFileTypes: true })

    for (const entry of entries) {
      const sourcePath = join(source, entry.name)
      const targetPath = join(target, entry.name)

      if (entry.isDirectory()) {
        this.copyDirRecursive(sourcePath, targetPath)
      } else {
        copyFileSync(sourcePath, targetPath)
      }
    }
  }
}

/**
 * Creates an isolated test context.
 *
 * Convenience function for creating a TestIsolation instance.
 *
 * @param options - Configuration options
 * @returns New TestIsolation instance
 */
export function createIsolation(options: IsolationOptions = {}): TestIsolation {
  return new TestIsolation(options)
}

/**
 * Runs a test function in an isolated context.
 *
 * Creates a new isolation context, runs the test, and cleans up.
 *
 * @param testFn - Test function that receives the isolation context
 * @param options - Isolation options
 * @returns Result of the test function
 *
 * @example
 * ```ts
 * const result = await withIsolation(async (ctx) => {
 *   const workDir = ctx.createWorkDir()
 *   // ... test code ...
 *   return someResult
 * })
 * ```
 */
export async function withIsolation<T>(
  testFn: (isolation: TestIsolation) => T | Promise<T>,
  options: IsolationOptions = {}
): Promise<T> {
  const isolation = new TestIsolation(options)

  try {
    return await testFn(isolation)
  } finally {
    isolation.dispose()
  }
}

/**
 * Simple in-memory store for test data isolation.
 *
 * Provides a Map-like interface that is isolated per test and
 * automatically cleared on dispose.
 */
export class IsolatedStore<K, V> {
  private store: Map<K, V> = new Map()
  private id: string

  constructor(id?: string) {
    this.id = id ?? randomUUID()
  }

  get(key: K): V | undefined {
    return this.store.get(key)
  }

  set(key: K, value: V): this {
    this.store.set(key, value)
    return this
  }

  has(key: K): boolean {
    return this.store.has(key)
  }

  delete(key: K): boolean {
    return this.store.delete(key)
  }

  clear(): void {
    this.store.clear()
  }

  get size(): number {
    return this.store.size
  }

  entries(): IterableIterator<[K, V]> {
    return this.store.entries()
  }

  keys(): IterableIterator<K> {
    return this.store.keys()
  }

  values(): IterableIterator<V> {
    return this.store.values()
  }

  toJSON(): Record<string, V> {
    const result: Record<string, V> = {}
    for (const [key, value] of this.store) {
      result[String(key)] = value
    }
    return result
  }

  getId(): string {
    return this.id
  }
}

/**
 * Creates an isolated key-value store for test data.
 *
 * @param id - Optional identifier for the store
 * @returns New IsolatedStore instance
 */
export function createStore<K = string, V = unknown>(id?: string): IsolatedStore<K, V> {
  return new IsolatedStore<K, V>(id)
}
