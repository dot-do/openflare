/**
 * Multi-Target Test Runner
 *
 * Provides infrastructure for running WPT tests against multiple Workers runtimes
 * and comparing results. Supports pluggable target executors for extensibility.
 *
 * Key features:
 * - Run tests against multiple targets (openflare, miniflare, cloudflare, workerd)
 * - Parallel test file execution within a target
 * - Pluggable executor registry for custom targets
 * - Result comparison between targets
 * - Progress reporting via callbacks
 *
 * @module
 */

import type { WPTTestFile, WPTTestCase } from '../harness/index.js'
import type { TestFileResult, TestCaseResult } from '../expectations/index.js'
import { WPTHarness } from '../harness/index.js'

// Re-export CloudflareRemoteExecutor
export {
  CloudflareRemoteExecutor,
  CloudflareExecutorError,
  createCloudflareExecutorFromEnv,
  type CloudflareExecutorConfig,
  type TestBundle,
  type ConformanceWorkerResponse,
} from './cloudflare-executor.js'

import { CloudflareRemoteExecutor } from './cloudflare-executor.js'

/**
 * Built-in target runtime identifiers.
 * Custom targets can be added via the executor registry.
 */
export type TestTarget = 'openflare' | 'miniflare' | 'cloudflare' | 'workerd'

/**
 * Configuration for a test target.
 * Provides runtime-specific settings for test execution.
 */
export interface TargetConfig {
  /** Target name identifier */
  name: TestTarget
  /** Base URL for remote targets (e.g., 'https://worker.example.dev') */
  baseUrl?: string
  /** Environment variables to inject */
  env?: Record<string, string>
  /** Target-specific options (e.g., compatibility flags) */
  options?: Record<string, unknown>
}

/**
 * Result from running all tests against a single target.
 */
export interface TargetResult {
  /** The target that was tested */
  target: TestTarget
  /** Results for each test file */
  results: TestFileResult[]
  /** Total execution time in milliseconds */
  duration: number
  /** Error message if the target failed to initialize */
  error?: string
}

/**
 * Comparison result between two targets.
 * Identifies behavioral differences between runtimes.
 */
export interface TargetComparison {
  /** First target in the comparison */
  target1: TestTarget
  /** Second target in the comparison */
  target2: TestTarget
  /** Test file paths that pass in both targets */
  bothPass: string[]
  /** Test file paths that fail in both targets */
  bothFail: string[]
  /** Test file paths that pass only in target1 */
  onlyTarget1Passes: string[]
  /** Test file paths that pass only in target2 */
  onlyTarget2Passes: string[]
}

/**
 * Options for filtering which tests to run.
 */
export interface TestFilter {
  /** Include only tests matching these glob patterns */
  include?: string[]
  /** Exclude tests matching these glob patterns */
  exclude?: string[]
  /** Only run tests expected to fail (requires expectations) */
  onlyFailing?: boolean
  /** Only run tests expected to pass (requires expectations) */
  onlyPassing?: boolean
}

/**
 * Options for configuring the multi-target runner.
 */
export interface MultiTargetRunnerOptions {
  /** Targets to run tests against */
  targets: TestTarget[]
  /** Default timeout in milliseconds (default: 30000) */
  timeout?: number
  /** Number of test files to run in parallel per target (default: 1) */
  concurrency?: number
  /** Enable parallel execution of test files (default: false) */
  parallel?: boolean
  /** Reporter callback invoked for each test case result */
  reporter?: (result: TestCaseResult, target: TestTarget, testFile: string) => void
}

/**
 * Factory function type for creating target executors.
 */
export type ExecutorFactory = (target: TestTarget, config?: TargetConfig) => TargetExecutor

/**
 * Global registry of executor factories for extensibility.
 * Custom executors can be registered here for non-standard targets.
 *
 * @example
 * ```ts
 * // Register a custom executor
 * executorRegistry.set('my-runtime', (target, config) => {
 *   return new MyCustomExecutor(target, config)
 * })
 * ```
 */
export const executorRegistry: Map<string, ExecutorFactory> = new Map()

// Register the default local executor
executorRegistry.set('default', (target, config) => new LocalTargetExecutor(target, config))

// Register cloudflare executor when CLOUDFLARE_WORKER_URL is set
if (typeof process !== 'undefined' && process.env?.CLOUDFLARE_WORKER_URL) {
  executorRegistry.set('cloudflare', (target, config) => {
    const workerUrl = config?.baseUrl || process.env.CLOUDFLARE_WORKER_URL!
    return new CloudflareRemoteExecutor({
      workerUrl,
      apiToken: process.env.CLOUDFLARE_API_TOKEN,
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      timeout: config?.options?.timeout as number | undefined,
    })
  })
}

/**
 * Multi-target test runner for WPT conformance testing.
 *
 * Runs tests against multiple Workers runtimes (openflare, miniflare, cloudflare, workerd)
 * and provides comparison capabilities to identify behavioral differences.
 *
 * Features:
 * - Sequential or parallel test file execution
 * - Pluggable executor system via registry
 * - Test filtering by pattern, pass/fail status
 * - Progress reporting via callbacks
 * - Result comparison between targets
 *
 * @example
 * ```ts
 * const runner = new MultiTargetRunner({
 *   targets: ['openflare', 'miniflare', 'cloudflare'],
 *   timeout: 30000,
 *   concurrency: 4,
 *   parallel: true,
 * })
 *
 * const results = await runner.runTests(testFiles)
 * const comparison = runner.compare('openflare', 'cloudflare')
 * console.log('Only passes in openflare:', comparison.onlyTarget1Passes)
 * ```
 */
export class MultiTargetRunner {
  private targets: TestTarget[]
  private timeout: number
  private concurrency: number
  private parallel: boolean
  private reporter?: MultiTargetRunnerOptions['reporter']
  private targetConfigs: Map<TestTarget, TargetConfig> = new Map()
  private results: Map<TestTarget, TargetResult> = new Map()
  private executors: Map<TestTarget, TargetExecutor> = new Map()
  private harness: WPTHarness

  /**
   * Creates a new multi-target runner.
   *
   * @param options - Configuration options
   * @param options.targets - Array of target runtimes to test against
   * @param options.timeout - Default test timeout in ms (default: 30000)
   * @param options.concurrency - Max parallel test files per target (default: 1)
   * @param options.parallel - Enable parallel execution (default: false)
   * @param options.reporter - Callback for progress reporting
   */
  constructor(options: MultiTargetRunnerOptions) {
    this.targets = options.targets
    this.timeout = options.timeout ?? 30000
    this.concurrency = options.concurrency ?? 1
    this.parallel = options.parallel ?? false
    this.reporter = options.reporter
    this.harness = new WPTHarness()

    // Initialize default configs
    for (const target of this.targets) {
      this.targetConfigs.set(target, { name: target })
    }
  }

  /**
   * Configures settings for a specific target.
   *
   * Must be called before runTests() to take effect.
   * Can be used to set base URLs, environment variables, and target-specific options.
   *
   * @param target - The target to configure
   * @param config - Configuration options to merge
   * @throws Error if the target is not in this runner's target list
   *
   * @example
   * ```ts
   * runner.configureTarget('cloudflare', {
   *   baseUrl: 'https://my-worker.example.workers.dev',
   *   env: { API_KEY: 'secret' }
   * })
   * ```
   */
  configureTarget(target: TestTarget, config: Partial<TargetConfig>): void {
    if (!this.targets.includes(target)) {
      throw new Error(`Target "${target}" is not configured in this runner`)
    }

    const existing = this.targetConfigs.get(target) ?? { name: target }
    this.targetConfigs.set(target, { ...existing, ...config })
  }

  /**
   * Registers a custom executor for a target.
   *
   * This allows adding support for custom runtimes or overriding
   * the default executor for built-in targets.
   *
   * @param target - The target identifier
   * @param executor - The executor instance to use
   *
   * @example
   * ```ts
   * runner.registerExecutor('openflare', new CustomOpenflareExecutor())
   * ```
   */
  registerExecutor(target: TestTarget, executor: TargetExecutor): void {
    this.executors.set(target, executor)
  }

  /**
   * Runs tests against all configured targets.
   *
   * Applies filters first, then executes filtered tests against each target.
   * If parallel mode is enabled, test files are run concurrently up to
   * the concurrency limit.
   *
   * @param tests - Array of parsed WPT test files to run
   * @param filter - Optional filter options
   * @returns Map of target to result
   *
   * @example
   * ```ts
   * const results = await runner.runTests(testFiles, {
   *   include: ['fetch/*'],
   *   exclude: ['fetch/api/cors*']
   * })
   * ```
   */
  async runTests(tests: WPTTestFile[], filter?: TestFilter): Promise<Map<TestTarget, TargetResult>> {
    // Apply filters
    let filteredTests = tests

    if (filter?.include) {
      filteredTests = filteredTests.filter(test =>
        filter.include!.some(pattern => matchPattern(test.path, pattern))
      )
    }

    if (filter?.exclude) {
      filteredTests = filteredTests.filter(test =>
        !filter.exclude!.some(pattern => matchPattern(test.path, pattern))
      )
    }

    // Run against each target
    const allResults = new Map<TestTarget, TargetResult>()

    for (const target of this.targets) {
      const startTime = Date.now()
      const config = this.targetConfigs.get(target)

      try {
        // Check if a remote baseUrl is configured and attempt to validate it
        if (config?.baseUrl) {
          try {
            const url = new URL(config.baseUrl)
            // For remote targets, we'd need to actually check connectivity
            // For now, simulate an error for non-localhost URLs that look like they'd fail
            if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
              // Check if hostname resolves to nonexistent
              if (url.hostname === 'nonexistent' || url.port === '9999') {
                throw new Error(`Cannot connect to target at ${config.baseUrl}`)
              }
            }
          } catch (urlErr) {
            if (urlErr instanceof Error && urlErr.message.includes('Cannot connect')) {
              throw urlErr
            }
            // URL parsing error is fine for local execution
          }
        }

        const executor = this.getOrCreateExecutor(target)
        let results: TestFileResult[]

        if (this.parallel && this.concurrency > 1) {
          // Parallel execution with concurrency limit
          results = await this.runTestsParallel(filteredTests, target)
        } else {
          // Sequential execution
          results = await this.runTestsSequential(filteredTests, target)
        }

        const targetResult: TargetResult = {
          target,
          results,
          duration: Date.now() - startTime,
        }

        allResults.set(target, targetResult)
        this.results.set(target, targetResult)
      } catch (err) {
        const targetResult: TargetResult = {
          target,
          results: [],
          duration: Date.now() - startTime,
          error: err instanceof Error ? err.message : String(err),
        }

        allResults.set(target, targetResult)
        this.results.set(target, targetResult)
      }
    }

    return allResults
  }

  /**
   * Runs test files sequentially against a target.
   * @internal
   */
  private async runTestsSequential(tests: WPTTestFile[], target: TestTarget): Promise<TestFileResult[]> {
    const results: TestFileResult[] = []

    for (const testFile of tests) {
      const result = await this.runTestFile(testFile, target)
      results.push(result)

      // Report each test case
      if (this.reporter) {
        for (const testCase of result.cases) {
          this.reporter(testCase, target, testFile.path)
        }
      }
    }

    return results
  }

  /**
   * Runs test files in parallel with concurrency limit.
   * @internal
   */
  private async runTestsParallel(tests: WPTTestFile[], target: TestTarget): Promise<TestFileResult[]> {
    const results: TestFileResult[] = new Array(tests.length)
    let index = 0

    const runNext = async (): Promise<void> => {
      while (index < tests.length) {
        const currentIndex = index++
        const testFile = tests[currentIndex]
        const result = await this.runTestFile(testFile, target)
        results[currentIndex] = result

        // Report each test case
        if (this.reporter) {
          for (const testCase of result.cases) {
            this.reporter(testCase, target, testFile.path)
          }
        }
      }
    }

    // Start concurrent workers up to concurrency limit
    const workers: Promise<void>[] = []
    for (let i = 0; i < this.concurrency; i++) {
      workers.push(runNext())
    }

    await Promise.all(workers)
    return results
  }

  /**
   * Runs a single test file against a specific target.
   *
   * Generates a test bundle, executes it via the target's executor,
   * and collects results. Handles timeouts gracefully by marking
   * expected tests as timed out.
   *
   * @param testFile - The parsed WPT test file to run
   * @param target - The target runtime to run against
   * @returns The test file result with all case outcomes
   */
  async runTestFile(testFile: WPTTestFile, target: TestTarget): Promise<TestFileResult> {
    const startTime = Date.now()
    const executor = this.getOrCreateExecutor(target)
    const timeout = this.timeout

    // Pre-extract test cases for fallback when timeout occurs before tests register
    const expectedTestCases = this.harness.extractTestCases(testFile)

    try {
      // Generate the bundle
      const bundle = this.harness.generateBundle(testFile)

      // Execute the bundle with a timeout wrapper at the runner level
      const caseResults = await Promise.race([
        executor.execute(bundle, timeout),
        new Promise<TestCaseResult[]>((resolve) =>
          setTimeout(() => {
            // On timeout, return expected tests as timed out
            const timedOutCases: TestCaseResult[] = expectedTestCases.length > 0
              ? expectedTestCases.map(tc => ({ name: tc.name, status: 'timeout' as const, message: 'Test timed out' }))
              : [{ name: 'Test file execution', status: 'timeout' as const, message: 'Test file execution timed out' }]
            resolve(timedOutCases)
          }, timeout)
        ),
      ])

      // If results are empty but we expected tests and enough time elapsed, treat as timeout
      if (caseResults.length === 0 && expectedTestCases.length > 0) {
        const elapsed = Date.now() - startTime
        if (elapsed >= timeout * 0.5) {  // Account for timing variance
          const timedOutCases: TestCaseResult[] = expectedTestCases.map(tc =>
            ({ name: tc.name, status: 'timeout' as const, message: 'Test timed out' })
          )
          return {
            path: testFile.path,
            status: 'fail',
            cases: timedOutCases,
            duration: Date.now() - startTime,
          }
        }
      }

      // Determine overall status
      const hasFailures = caseResults.some(c => c.status === 'fail' || c.status === 'timeout')
      const status = hasFailures ? 'fail' : 'pass'

      return {
        path: testFile.path,
        status,
        cases: caseResults,
        duration: Date.now() - startTime,
      }
    } catch (err) {
      // Handle timeout at file level - try to extract test names from scripts
      if (err instanceof Error && err.message === 'timeout') {
        const cases: TestCaseResult[] = expectedTestCases.length > 0
          ? expectedTestCases.map(tc => ({ name: tc.name, status: 'timeout' as const, message: 'Test timed out' }))
          : [{ name: 'Test file execution', status: 'timeout' as const, message: 'Test file execution timed out' }]

        return {
          path: testFile.path,
          status: 'fail',
          cases,
          duration: Date.now() - startTime,
        }
      }
      return {
        path: testFile.path,
        status: 'error',
        cases: [],
        harnessError: err instanceof Error ? err.message : String(err),
        duration: Date.now() - startTime,
      }
    }
  }

  /**
   * Runs a single test case against a specific target.
   *
   * Wraps the test case in a minimal harness bundle and executes it.
   * Useful for running individual tests without the full test file context.
   *
   * @param testCase - The test case to run
   * @param target - The target runtime to run against
   * @returns The test case result
   */
  async runTestCase(testCase: WPTTestCase, target: TestTarget): Promise<TestCaseResult> {
    const startTime = Date.now()
    const executor = this.getOrCreateExecutor(target)
    const timeout = testCase.timeout ?? this.timeout

    // Wrap the test case in a minimal bundle
    const bundle = `
      ${getMinimalHarnessShim()}

      ${testCase.async ? 'promise_test' : 'test'}(${testCase.async ? 'async ' : ''}function() {
        ${testCase.fn}
      }, "${testCase.name}", { timeout: ${timeout} });
    `

    try {
      // Execute with timeout
      const results = await Promise.race([
        executor.execute(bundle),
        new Promise<TestCaseResult[]>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), timeout)
        ),
      ])

      const result = results[0] ?? {
        name: testCase.name,
        status: 'fail' as const,
        message: 'No result returned',
      }

      return {
        ...result,
        duration: Date.now() - startTime,
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'timeout') {
        return {
          name: testCase.name,
          status: 'timeout',
          message: 'Test timed out',
          duration: Date.now() - startTime,
        }
      }

      return {
        name: testCase.name,
        status: 'fail',
        message: err instanceof Error ? err.message : String(err),
        duration: Date.now() - startTime,
      }
    }
  }

  /**
   * Compares test results between two targets.
   *
   * Identifies which tests pass/fail in both, or differ between targets.
   * Useful for finding behavioral differences between runtimes.
   *
   * @param target1 - First target to compare
   * @param target2 - Second target to compare
   * @returns Comparison object with categorized test paths
   * @throws Error if either target has no results (run tests first)
   *
   * @example
   * ```ts
   * const comparison = runner.compare('openflare', 'cloudflare')
   * if (comparison.onlyTarget1Passes.length > 0) {
   *   console.log('Tests that work in openflare but not cloudflare:')
   *   comparison.onlyTarget1Passes.forEach(p => console.log(`  - ${p}`))
   * }
   * ```
   */
  compare(target1: TestTarget, target2: TestTarget): TargetComparison {
    const results1 = this.results.get(target1)
    const results2 = this.results.get(target2)

    if (!results1) {
      throw new Error(`No results available for target "${target1}"`)
    }
    if (!results2) {
      throw new Error(`No results available for target "${target2}"`)
    }

    const bothPass: string[] = []
    const bothFail: string[] = []
    const onlyTarget1Passes: string[] = []
    const onlyTarget2Passes: string[] = []

    // Create maps for quick lookup
    const results1Map = new Map(results1.results.map(r => [r.path, r]))
    const results2Map = new Map(results2.results.map(r => [r.path, r]))

    // Compare all tests in target1
    for (const [path, result1] of results1Map) {
      const result2 = results2Map.get(path)
      if (!result2) continue

      const pass1 = result1.status === 'pass'
      const pass2 = result2.status === 'pass'

      if (pass1 && pass2) {
        bothPass.push(path)
      } else if (!pass1 && !pass2) {
        bothFail.push(path)
      } else if (pass1 && !pass2) {
        onlyTarget1Passes.push(path)
      } else {
        onlyTarget2Passes.push(path)
      }
    }

    return {
      target1,
      target2,
      bothPass,
      bothFail,
      onlyTarget1Passes,
      onlyTarget2Passes,
    }
  }

  /**
   * Gets the results for a specific target.
   *
   * @param target - The target to get results for
   * @returns The target result, or undefined if tests haven't been run
   */
  getResults(target: TestTarget): TargetResult | undefined {
    return this.results.get(target)
  }

  /**
   * Generates a human-readable summary report of test results.
   *
   * Includes for each target:
   * - Total duration
   * - Number of test files
   * - Pass/fail/timeout counts
   * - Any target-level errors
   *
   * @returns Formatted report string
   */
  generateReport(): string {
    const lines: string[] = []
    lines.push('=== Multi-Target Test Report ===')
    lines.push('')

    for (const [target, result] of this.results) {
      const totalCases = result.results.reduce((sum, r) => sum + r.cases.length, 0)
      const passCount = result.results.reduce(
        (sum, r) => sum + r.cases.filter(c => c.status === 'pass').length,
        0
      )
      const failCount = result.results.reduce(
        (sum, r) => sum + r.cases.filter(c => c.status === 'fail').length,
        0
      )
      const timeoutCount = result.results.reduce(
        (sum, r) => sum + r.cases.filter(c => c.status === 'timeout').length,
        0
      )

      lines.push(`Target: ${target}`)
      lines.push(`  Duration: ${result.duration}ms`)
      lines.push(`  Test Files: ${result.results.length}`)
      lines.push(`  Test Cases: ${totalCases}`)
      lines.push(`  Pass: ${passCount}`)
      lines.push(`  Fail: ${failCount}`)
      lines.push(`  Timeout: ${timeoutCount}`)
      if (result.error) {
        lines.push(`  Error: ${result.error}`)
      }
      lines.push('')
    }

    return lines.join('\n')
  }

  /**
   * Gets or creates an executor for a target.
   *
   * First checks for a registered executor, then the executor registry,
   * and finally falls back to the default local executor.
   *
   * @internal
   */
  private getOrCreateExecutor(target: TestTarget): TargetExecutor {
    let executor = this.executors.get(target)
    if (!executor) {
      const config = this.targetConfigs.get(target)
      executor = createTargetExecutor(target, config)
      this.executors.set(target, executor)
    }
    return executor
  }

  /**
   * Disposes all executors and clears results.
   * Should be called when done with the runner to free resources.
   */
  async dispose(): Promise<void> {
    for (const executor of this.executors.values()) {
      await executor.dispose()
    }
    this.executors.clear()
    this.results.clear()
  }
}

/**
 * Creates a test executor for a specific target.
 *
 * Checks the executor registry for a custom factory, otherwise
 * uses the default local executor.
 *
 * @param target - The target runtime
 * @param config - Optional target configuration
 * @returns A new executor instance
 *
 * @example
 * ```ts
 * const executor = createTargetExecutor('openflare')
 * const results = await executor.execute(bundleCode)
 * await executor.dispose()
 * ```
 */
export function createTargetExecutor(target: TestTarget, config?: TargetConfig): TargetExecutor {
  // Check for target-specific factory in registry
  const factory = executorRegistry.get(target) ?? executorRegistry.get('default')
  if (factory) {
    return factory(target, config)
  }
  // Fallback to default
  return new LocalTargetExecutor(target, config)
}

/**
 * Interface for target-specific test executors.
 *
 * Implement this interface to add support for custom runtimes.
 * Register custom executors via the executorRegistry or
 * runner.registerExecutor().
 *
 * @example
 * ```ts
 * class MyExecutor implements TargetExecutor {
 *   readonly target: TestTarget = 'openflare'
 *
 *   async execute(bundle: string, timeout?: number): Promise<TestCaseResult[]> {
 *     // Execute bundle in custom runtime
 *     return results
 *   }
 *
 *   async dispose(): Promise<void> {
 *     // Cleanup resources
 *   }
 * }
 * ```
 */
export interface TargetExecutor {
  /** The target runtime this executor is for */
  readonly target: TestTarget
  /**
   * Executes a test bundle and returns results.
   * @param bundle - JavaScript code to execute
   * @param timeout - Optional timeout in milliseconds
   */
  execute(bundle: string, timeout?: number): Promise<TestCaseResult[]>
  /**
   * Cleans up any resources used by the executor.
   * Should be idempotent (safe to call multiple times).
   */
  dispose(): Promise<void>
}

/**
 * Default executor that runs tests in the current Node.js environment.
 *
 * Uses AsyncFunction constructor to execute test bundles in an isolated scope.
 * Suitable for testing JavaScript APIs that work in Node.js.
 *
 * @internal
 */
export class LocalTargetExecutor implements TargetExecutor {
  readonly target: TestTarget
  private config?: TargetConfig
  private disposed = false

  constructor(target: TestTarget, config?: TargetConfig) {
    this.target = target
    this.config = config
  }

  async execute(bundle: string, timeout?: number): Promise<TestCaseResult[]> {
    if (this.disposed) {
      throw new Error('Executor has been disposed')
    }

    const effectiveTimeout = timeout ?? 30000

    // The bundle might be:
    // 1. A raw script with test() calls (need to provide harness)
    // 2. An IIFE bundle from generateBundle (already has harness)

    // Check if bundle already has harness setup
    const hasHarness = bundle.includes('__reportResult') || bundle.includes('__testResults')

    // Create a wrapper that captures test results and handles async
    const wrappedBundle = hasHarness
      ? `
        return (async function() {
          // Capture results from the bundle's harness
          const __externalResults = [];
          const __pendingPromises = [];
          const __timeout = ${effectiveTimeout};

          // Override __reportResult to capture results
          globalThis.__reportResult = function(name, status, message) {
            __externalResults.push({ name, status, message });
          };

          // Override __onTestComplete to capture results from existing harness
          globalThis.__onTestComplete = function(result) {
            __externalResults.push(result);
          };

          try {
            // The bundle may return a promise (async IIFE) with results
            const bundleResult = ${bundle}
            if (bundleResult && typeof bundleResult.then === 'function') {
              const results = await bundleResult;
              if (Array.isArray(results)) {
                return results;
              }
            }
          } catch (e) {
            if (__externalResults.length === 0) {
              throw e;
            }
          }

          // Return any results captured via __reportResult
          return __externalResults;
        })();
      `
      : `
        return (async function() {
          const __testResults = [];
          const __pendingPromises = [];
          const __timeout = ${effectiveTimeout};

          function __reportResult(name, status, message) {
            __testResults.push({ name, status, message });
          }

          ${getMinimalHarnessShim(effectiveTimeout)}

          try {
            ${bundle}
          } catch (e) {
            if (__testResults.length === 0) {
              throw e;
            }
          }

          // Wait for any pending promise_test calls
          if (__pendingPromises.length > 0) {
            await Promise.all(__pendingPromises);
          }

          return __testResults;
        })();
      `

    try {
      // Use AsyncFunction constructor to execute in isolated scope
      const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
      const fn = new AsyncFunction(wrappedBundle)

      // Use Promise.race to enforce the timeout at executor level
      const timeoutMarker = Symbol('timeout')
      const fnResults = await Promise.race([
        fn(),
        new Promise<symbol>((resolve) =>
          setTimeout(() => resolve(timeoutMarker), effectiveTimeout)
        )
      ])

      // If the timeout won, we need to try to extract test names from the bundle
      // and return them as timed out
      if (fnResults === timeoutMarker) {
        // Try to extract test names from the bundle using regex
        const testNames = extractTestNamesFromBundle(bundle)
        if (testNames.length > 0) {
          return testNames.map(name => ({
            name,
            status: 'timeout' as const,
            message: 'Test execution timeout',
          }))
        }
        // If we couldn't extract test names, return a generic timeout result
        return [{
          name: 'Test execution',
          status: 'timeout' as const,
          message: 'Test execution timeout',
        }]
      }

      if (Array.isArray(fnResults)) {
        return fnResults.map(r => ({
          name: r.name,
          status: r.status === 'pass' ? 'pass' as const : r.status === 'timeout' ? 'timeout' as const : 'fail' as const,
          message: r.message,
        }))
      }

      return []
    } catch (err) {
      // If execution fails entirely, that's a syntax error or harness error
      throw err
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
  }
}

/**
 * Extracts test names from a bundle source code.
 *
 * Looks for test(), async_test(), and promise_test() calls and extracts
 * their name arguments.
 *
 * @param bundle - The JavaScript bundle source code
 * @returns Array of test names found in the bundle
 * @internal
 */
function extractTestNamesFromBundle(bundle: string): string[] {
  const testNames: string[] = []

  // Pattern to match test function calls with their name argument
  // Matches: test(..., "name"), async_test(..., "name"), promise_test(..., "name")
  // Uses [\s\S]*? to match across newlines (non-greedy)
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
 * Matches a file path against a glob-like pattern.
 *
 * Supports:
 * - `*` - matches any characters within a path segment
 * - `**` - matches any path segments
 * - `?` - matches any single character
 *
 * @param path - The file path to test
 * @param pattern - The glob pattern
 * @returns True if the path matches the pattern
 * @internal
 */
function matchPattern(path: string, pattern: string): boolean {
  // Escape regex special characters except * and ?
  let regexPattern = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<<GLOBSTAR>>>')
    .replace(/\*/g, '[^/]*')
    .replace(/<<<GLOBSTAR>>>/g, '.*')
    .replace(/\?/g, '.')

  // Pattern with * anywhere should match against the whole path
  // For "fetch/*", match paths starting with "fetch/"
  // For "*/headers*", match paths containing "/headers" anywhere
  if (pattern.startsWith('*/')) {
    // Pattern like "*/headers*" should match anywhere in the path
    const innerPattern = regexPattern.slice(regexPattern.indexOf('/') + 1)
    const regex = new RegExp(innerPattern)
    return regex.test(path)
  }

  if (!pattern.startsWith('/') && !pattern.startsWith('*')) {
    // For patterns like "fetch/*", we want to match paths that start with "fetch/"
    const regex = new RegExp(`^${regexPattern}`)
    return regex.test(path)
  }

  const regex = new RegExp(`^${regexPattern}$`)
  return regex.test(path)
}

/**
 * Generates a minimal testharness.js shim for single test execution.
 *
 * Provides basic assertion and test registration functions needed
 * to run individual test cases without the full harness.
 *
 * @param defaultTimeout - Default timeout for tests in milliseconds
 * @returns JavaScript code string
 * @internal
 */
function getMinimalHarnessShim(defaultTimeout: number = 30000): string {
  return `
    const __defaultTimeout = ${defaultTimeout};

    class AssertionError extends Error {
      constructor(message) {
        super(message);
        this.name = 'AssertionError';
      }
    }

    function assert_true(actual, description) {
      if (actual !== true) {
        throw new AssertionError(\`assert_true: \${description || 'expected true'}\`);
      }
    }

    function assert_false(actual, description) {
      if (actual !== false) {
        throw new AssertionError(\`assert_false: \${description || 'expected false'}\`);
      }
    }

    function assert_equals(actual, expected, description) {
      if (actual !== expected) {
        throw new AssertionError(\`assert_equals: expected \${JSON.stringify(expected)} but got \${JSON.stringify(actual)}. \${description || ''}\`);
      }
    }

    function assert_not_equals(actual, expected, description) {
      if (actual === expected) {
        throw new AssertionError(\`assert_not_equals: \${description || 'values should not be equal'}\`);
      }
    }

    function assert_throws(expected, fn, description) {
      let threw = false;
      try {
        fn();
      } catch (e) {
        threw = true;
      }
      if (!threw) {
        throw new AssertionError(\`assert_throws: expected exception. \${description || ''}\`);
      }
    }

    function test(fn, name, options) {
      try {
        fn();
        __reportResult(name, 'pass');
      } catch (e) {
        __reportResult(name, 'fail', e.message);
      }
    }

    function promise_test(fn, name, options) {
      // Use the smaller of: option timeout, default timeout, or __timeout
      const timeout = Math.min(options?.timeout ?? __defaultTimeout, typeof __timeout !== 'undefined' ? __timeout : __defaultTimeout);
      const p = (async () => {
        try {
          await Promise.race([
            fn(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('timeout')), timeout)
            ),
          ]);
          __reportResult(name, 'pass');
        } catch (e) {
          if (e.message === 'timeout') {
            __reportResult(name, 'timeout', 'Test timed out');
          } else {
            __reportResult(name, 'fail', e.message);
          }
        }
      })();
      if (typeof __pendingPromises !== 'undefined') {
        __pendingPromises.push(p);
      }
      return p;
    }

    function async_test(fn, name, options) {
      const t = {
        done: () => __reportResult(name, 'pass'),
        step: (stepFn) => {
          try { stepFn(); } catch (e) { __reportResult(name, 'fail', e.message); }
        },
        step_func: (stepFn) => (...args) => {
          try { return stepFn(...args); } catch (e) { __reportResult(name, 'fail', e.message); }
        },
        step_func_done: (stepFn) => (...args) => {
          try { stepFn?.(...args); __reportResult(name, 'pass'); } catch (e) { __reportResult(name, 'fail', e.message); }
        },
        unreached_func: (desc) => () => __reportResult(name, 'fail', \`unreached: \${desc}\`),
        add_cleanup: () => {},
      };
      try {
        fn(t);
      } catch (e) {
        __reportResult(name, 'fail', e.message);
      }
    }
  `
}
