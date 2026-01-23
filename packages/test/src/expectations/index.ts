/**
 * Expectation JSON Tracking System
 *
 * Manages test expectations in a format compatible with Deno's wpt.ts.
 * The expectation format uses a tree structure mirroring the test directory hierarchy:
 *
 * - `true`: All tests in the file should pass
 * - `false`: All tests fail or there's a harness error
 * - `string[]`: List of specific test case names expected to fail
 *
 * @example
 * ```json
 * {
 *   "fetch": {
 *     "api": {
 *       "basic.any.html": true,
 *       "headers.any.html": ["Header iteration order"]
 *     }
 *   },
 *   "url": {
 *     "url-constructor.any.html": false
 *   }
 * }
 * ```
 *
 * @module
 */

import { promises as fs } from 'node:fs'

/**
 * Expectation value for a single test file.
 *
 * - `true`: All tests in the file should pass
 * - `false`: All tests fail or there's a harness error (file won't execute)
 * - `string[]`: List of specific test case names expected to fail (others should pass)
 */
export type ExpectationValue = boolean | string[]

/**
 * Nested expectation structure mirroring the test directory hierarchy.
 * Each key represents either a directory (containing more ExpectationTree)
 * or a test file (containing an ExpectationValue).
 */
export interface ExpectationTree {
  [key: string]: ExpectationValue | ExpectationTree
}

/**
 * Result of running a single test case within a test file.
 */
export interface TestCaseResult {
  /** The test case name as specified in the test() call */
  name: string
  /** The outcome of the test */
  status: 'pass' | 'fail' | 'skip' | 'timeout'
  /** Error message if the test failed */
  message?: string
  /** Execution time in milliseconds */
  duration?: number
}

/**
 * Result of running all test cases in a single test file.
 */
export interface TestFileResult {
  /** Relative path to the test file */
  path: string
  /** Overall outcome: 'pass' if all cases pass, 'fail' if any fail, 'error' on harness error */
  status: 'pass' | 'fail' | 'error'
  /** Results for each test case in the file */
  cases: TestCaseResult[]
  /** Error message if the harness failed before tests could run */
  harnessError?: string
  /** Total execution time in milliseconds */
  duration?: number
}

/**
 * Represents the differences between expected and actual test results.
 * Used to detect regressions and improvements.
 */
export interface ExpectationDiff {
  /** Test files that now pass (were expected to fail) - potential improvements */
  newPasses: string[]
  /** Test files that now fail (were expected to pass) - regressions */
  newFailures: string[]
  /** Individual test cases whose status changed */
  changed: Array<{
    /** Full test identifier: "path/to/file.html::test case name" */
    test: string
    /** What we expected based on the expectation file */
    expected: 'pass' | 'fail'
    /** What actually happened */
    actual: 'pass' | 'fail'
  }>
}

/**
 * Options for configuring the ExpectationManager.
 */
export interface ExpectationManagerOptions {
  /** Path to the expectation.json file */
  path: string
  /** Whether to automatically save after update() calls (default: false) */
  autoSave?: boolean
  /** Enable lazy loading - defer loading until first access (default: false) */
  lazyLoad?: boolean
}

/**
 * Manages test expectations stored in an expectation.json file.
 *
 * Provides functionality for:
 * - Loading and saving expectation files
 * - Querying expectations by test path
 * - Computing diffs between expected and actual results
 * - Updating expectations based on test results
 *
 * Supports lazy loading to defer file I/O until the first access,
 * which can improve startup performance when expectations may not be needed.
 *
 * @example
 * ```ts
 * const manager = new ExpectationManager('./expectations.json')
 * await manager.load()
 *
 * // Check for regressions
 * const diff = manager.diff(testResults)
 * if (diff.newFailures.length > 0) {
 *   console.log('Regressions:', diff.newFailures)
 * }
 *
 * // Update expectations to match results
 * manager.update(testResults)
 * await manager.save()
 * ```
 *
 * @example
 * ```ts
 * // Lazy loading - file is loaded on first get/diff/update call
 * const manager = new ExpectationManager({
 *   path: './expectations.json',
 *   lazyLoad: true
 * })
 * // No file I/O yet...
 * const expectation = await manager.getAsync('fetch/basic.any.html') // File loaded here
 * ```
 */
export class ExpectationManager {
  private filePath: string
  private autoSave: boolean
  private lazyLoad: boolean
  private tree: ExpectationTree = {}
  private loaded = false
  private loadPromise: Promise<void> | null = null

  /**
   * Creates a new ExpectationManager instance.
   *
   * @param options - Either a string path to the expectation file, or an options object
   */
  constructor(options: ExpectationManagerOptions | string) {
    if (typeof options === 'string') {
      this.filePath = options
      this.autoSave = false
      this.lazyLoad = false
    } else {
      this.filePath = options.path
      this.autoSave = options.autoSave ?? false
      this.lazyLoad = options.lazyLoad ?? false
    }
  }

  /**
   * Checks if the expectation file has been loaded.
   * @returns True if load() has been called successfully
   */
  isLoaded(): boolean {
    return this.loaded
  }

  /**
   * Loads expectations from the file.
   *
   * This method is idempotent - calling it multiple times will reload from disk.
   * For lazy loading, use the lazyLoad option and call getAsync/ensureLoaded instead.
   *
   * @throws Error if the file cannot be read or contains invalid JSON
   */
  async load(): Promise<void> {
    const content = await fs.readFile(this.filePath, 'utf-8')
    this.tree = parseExpectationJson(content)
    this.loaded = true
  }

  /**
   * Ensures the expectation file is loaded (for lazy loading support).
   * Safe to call multiple times - only loads once.
   *
   * @internal
   */
  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    if (this.loadPromise) {
      await this.loadPromise
      return
    }
    this.loadPromise = this.load()
    await this.loadPromise
    this.loadPromise = null
  }

  /**
   * Gets an expectation value with lazy loading support.
   * Loads the file on first call if lazyLoad is enabled.
   *
   * @param path - The test file path (e.g., 'fetch/api/basic.any.html')
   * @returns The expectation value, or undefined if not found
   */
  async getAsync(path: string): Promise<ExpectationValue | undefined> {
    if (this.lazyLoad && !this.loaded) {
      await this.ensureLoaded()
    }
    return this.get(path)
  }

  /**
   * Saves the current expectations to the file.
   *
   * The file is formatted with 2-space indentation for readability.
   *
   * @throws Error if the file cannot be written
   */
  async save(): Promise<void> {
    const content = JSON.stringify(this.tree, null, 2)
    await fs.writeFile(this.filePath, content, 'utf-8')
  }

  /**
   * Gets the expectation value for a specific test file path.
   *
   * Navigates the tree structure using path segments (e.g., 'fetch/api/basic.any.html'
   * looks up tree.fetch.api['basic.any.html']).
   *
   * @param path - The test file path with forward slash separators
   * @returns The expectation value (true, false, or string[]), or undefined if not found
   *
   * @example
   * ```ts
   * const exp = manager.get('fetch/api/basic.any.html')
   * if (exp === true) console.log('All tests should pass')
   * else if (Array.isArray(exp)) console.log('Failing tests:', exp)
   * ```
   */
  get(path: string): ExpectationValue | undefined {
    const parts = path.split('/')
    let current: ExpectationTree | ExpectationValue = this.tree

    for (const part of parts) {
      if (current === null || typeof current !== 'object' || Array.isArray(current)) {
        return undefined
      }
      current = current[part]
      if (current === undefined) {
        return undefined
      }
    }

    // Check if we've reached an expectation value
    if (typeof current === 'boolean' || Array.isArray(current)) {
      return current
    }

    return undefined
  }

  /**
   * Sets the expectation value for a specific test file path.
   *
   * Creates nested structure automatically if it doesn't exist.
   * Overwrites any existing expectation at the path.
   *
   * @param path - The test file path with forward slash separators
   * @param value - The expectation value to set
   *
   * @example
   * ```ts
   * manager.set('fetch/api/basic.any.html', true)
   * manager.set('url/url-constructor.any.html', ['parsing test'])
   * ```
   */
  set(path: string, value: ExpectationValue): void {
    const parts = path.split('/')
    const filename = parts.pop()!

    let current: ExpectationTree = this.tree

    // Navigate/create nested structure
    for (const part of parts) {
      if (!(part in current) || typeof current[part] !== 'object' || Array.isArray(current[part])) {
        current[part] = {}
      }
      current = current[part] as ExpectationTree
    }

    current[filename] = value
  }

  /**
   * Compares actual test results against stored expectations.
   *
   * Identifies:
   * - New passes: Tests that were expected to fail but now pass (improvements)
   * - New failures: Tests that were expected to pass but now fail (regressions)
   * - Changed: Individual test cases whose status differs from expectation
   *
   * @param results - Array of test file results to compare
   * @returns Diff object describing all differences found
   *
   * @example
   * ```ts
   * const diff = manager.diff(testResults)
   * if (diff.newFailures.length > 0) {
   *   console.error('Regressions detected!')
   *   process.exit(1)
   * }
   * ```
   */
  diff(results: TestFileResult[]): ExpectationDiff {
    const newPasses: string[] = []
    const newFailures: string[] = []
    const changed: ExpectationDiff['changed'] = []

    for (const result of results) {
      const expected = this.get(result.path)
      const actualValue = resultsToExpectation(result)

      // Determine expected state at file level
      const expectedAllPass = expected === true
      const expectedAllFail = expected === false
      const expectedFailures = Array.isArray(expected) ? expected : []

      // Determine actual state at file level
      const actualAllPass = actualValue === true
      const actualAllFail = actualValue === false
      const actualFailures = Array.isArray(actualValue) ? actualValue : []

      if (expected === undefined) {
        // New test file
        if (actualAllPass) {
          newPasses.push(result.path)
        }
        continue
      }

      // File-level comparison
      if (expectedAllFail && actualAllPass) {
        // Was expected to fail, now passes
        newPasses.push(result.path)
      } else if (expectedAllPass && (actualAllFail || actualFailures.length > 0)) {
        // Was expected to pass, now fails
        newFailures.push(result.path)
      } else if (expectedAllPass && actualAllPass) {
        // Both pass, nothing changed
        continue
      } else if (expectedAllFail && actualAllFail) {
        // Both fail, nothing changed
        continue
      }

      // Test case level comparison when dealing with arrays
      if (Array.isArray(expected) || Array.isArray(actualValue)) {
        // Check each test case
        for (const testCase of result.cases) {
          const wasExpectedToFail = expectedFailures.includes(testCase.name)
          const nowFails = testCase.status === 'fail' || testCase.status === 'timeout'

          if (wasExpectedToFail && !nowFails) {
            // Was expected to fail, now passes
            changed.push({
              test: `${result.path}::${testCase.name}`,
              expected: 'fail',
              actual: 'pass',
            })
          } else if (!wasExpectedToFail && nowFails) {
            // Was expected to pass, now fails
            changed.push({
              test: `${result.path}::${testCase.name}`,
              expected: 'pass',
              actual: 'fail',
            })
          }
        }
      }
    }

    return { newPasses, newFailures, changed }
  }

  /**
   * Updates expectations to match actual test results.
   *
   * For each test file result, computes the appropriate expectation value:
   * - true: if all tests passed
   * - false: if there was a harness error or all tests failed
   * - string[]: list of failing test names if some (but not all) failed
   *
   * Does not automatically save - call save() after to persist changes.
   *
   * @param results - Array of test file results to update from
   *
   * @example
   * ```ts
   * manager.update(testResults)
   * await manager.save() // Persist to disk
   * ```
   */
  update(results: TestFileResult[]): void {
    for (const result of results) {
      const expectation = resultsToExpectation(result)
      this.set(result.path, expectation)
    }
  }

  /**
   * Merges another expectation tree into the current one.
   *
   * Performs a deep merge - nested objects are merged recursively,
   * while primitive values (booleans, arrays) are overwritten.
   *
   * @param other - The expectation tree to merge in
   *
   * @example
   * ```ts
   * // Merge expectations from another source
   * manager.merge({
   *   fetch: { 'new-test.any.html': true }
   * })
   * ```
   */
  merge(other: ExpectationTree): void {
    this.tree = deepMerge(this.tree, other)
  }

  /**
   * Returns the full expectation tree as a plain object.
   *
   * Useful for serialization or inspection.
   *
   * @returns The complete expectation tree
   */
  toJSON(): ExpectationTree {
    return this.tree
  }
}

/**
 * Converts test file results to the appropriate expectation value.
 *
 * Rules:
 * - Returns `false` if there's a harness error (tests couldn't run)
 * - Returns `true` if all test cases passed
 * - Returns `false` if all test cases failed
 * - Returns `string[]` with failing test names if some passed and some failed
 *
 * Timeout status is treated as failure. Skip status is treated as pass.
 *
 * @param results - The test file result to convert
 * @returns The appropriate expectation value
 *
 * @example
 * ```ts
 * const expectation = resultsToExpectation(fileResult)
 * manager.set(fileResult.path, expectation)
 * ```
 */
export function resultsToExpectation(results: TestFileResult): ExpectationValue {
  // If harness error, return false
  if (results.status === 'error' || results.harnessError) {
    return false
  }

  // Count failures (fail and timeout are failures, skip is treated as pass)
  const failures = results.cases.filter(
    c => c.status === 'fail' || c.status === 'timeout'
  )

  // All pass
  if (failures.length === 0) {
    return true
  }

  // All fail
  if (failures.length === results.cases.length) {
    return false
  }

  // Some fail - return list of failing test names
  return failures.map(c => c.name)
}

/**
 * Parses a JSON string into an ExpectationTree.
 *
 * Validates that the parsed value is an object (not null, not an array).
 *
 * @param json - The JSON string to parse
 * @returns The parsed expectation tree
 * @throws SyntaxError if the JSON is malformed
 * @throws Error if the JSON is not an object
 *
 * @example
 * ```ts
 * const tree = parseExpectationJson('{"fetch": {"basic.any.html": true}}')
 * ```
 */
export function parseExpectationJson(json: string): ExpectationTree {
  const parsed = JSON.parse(json)

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Expected expectation.json to be an object')
  }

  return parsed as ExpectationTree
}

/**
 * Performs a deep merge of two expectation trees.
 *
 * Source values overwrite target values at the same path.
 * Nested objects are merged recursively.
 *
 * @param target - The base tree to merge into
 * @param source - The tree to merge from (takes precedence)
 * @returns A new merged tree (neither input is mutated)
 * @internal
 */
function deepMerge(target: ExpectationTree, source: ExpectationTree): ExpectationTree {
  const result: ExpectationTree = { ...target }

  for (const key of Object.keys(source)) {
    const sourceValue = source[key]
    const targetValue = result[key]

    // If source value is a primitive expectation value, just set it
    if (typeof sourceValue === 'boolean' || Array.isArray(sourceValue)) {
      result[key] = sourceValue
    }
    // If source is an object and target is also an object, merge recursively
    else if (
      typeof sourceValue === 'object' &&
      sourceValue !== null &&
      typeof targetValue === 'object' &&
      targetValue !== null &&
      !Array.isArray(targetValue)
    ) {
      result[key] = deepMerge(targetValue as ExpectationTree, sourceValue as ExpectationTree)
    }
    // Otherwise, just set
    else {
      result[key] = sourceValue
    }
  }

  return result
}
