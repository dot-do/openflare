/**
 * @openflare/test - WPT conformance test infrastructure
 *
 * Run Web Platform Tests against multiple targets:
 * - openflare: OpenFlare runtime
 * - miniflare: Miniflare local development
 * - cloudflare: Cloudflare Workers production
 *
 * @example
 * ```ts
 * import { WPTHarness, ExpectationManager, MultiTargetRunner } from '@openflare/test'
 *
 * const harness = new WPTHarness()
 * const tests = await harness.parseTestFile('fetch/basic.any.html')
 *
 * const runner = new MultiTargetRunner(['openflare', 'miniflare'])
 * const results = await runner.runTests(tests)
 *
 * const expectations = new ExpectationManager('./expectations.json')
 * expectations.update(results)
 * ```
 *
 * @module @openflare/test
 */

// ============================================================================
// WPT Test Harness
// ============================================================================

// Classes
export { WPTHarness } from './harness/index.js'

// Types
export type {
  WPTScript,
  WPTTestFile,
  WPTTestCase,
  ParseOptions,
  WPTHarnessOptions,
} from './harness/index.js'

// Utility functions
export { parseWPTHtml, resolveScriptSrc } from './harness/index.js'

// ============================================================================
// Expectation Management
// ============================================================================

// Classes
export { ExpectationManager } from './expectations/index.js'

// Types
export type {
  ExpectationValue,
  ExpectationTree,
  TestCaseResult,
  TestFileResult,
  ExpectationDiff,
  ExpectationManagerOptions,
} from './expectations/index.js'

// Utility functions
export { resultsToExpectation, parseExpectationJson } from './expectations/index.js'

// ============================================================================
// Multi-Target Test Runner
// ============================================================================

// Classes
export {
  MultiTargetRunner,
  LocalTargetExecutor,
  CloudflareRemoteExecutor,
  CloudflareExecutorError,
} from './runners/index.js'

// Types
export type {
  TestTarget,
  TargetConfig,
  TargetResult,
  TargetComparison,
  TestFilter,
  MultiTargetRunnerOptions,
  ExecutorFactory,
  TargetExecutor,
  CloudflareExecutorConfig,
  TestBundle,
  ConformanceWorkerResponse,
} from './runners/index.js'

// Constants and utilities
export {
  executorRegistry,
  createTargetExecutor,
  createCloudflareExecutorFromEnv,
} from './runners/index.js'

// ============================================================================
// E2E Test Infrastructure
// ============================================================================

// Classes
export { E2ETestSetup, TestIsolation, TestEnvironment, IsolatedStore } from './e2e/index.js'

// Types
export type {
  SetupCallback,
  CleanupCallback,
  E2ESetupConfig,
  CleanupResource,
  IsolationOptions,
  StateSnapshot,
  TestEnvConfig,
  EnvValue,
} from './e2e/index.js'

// Setup utilities
export { createE2ESetup, withSetup, timeout, retry as retrySetup } from './e2e/index.js'

// Isolation utilities
export { createIsolation, withIsolation, createStore } from './e2e/index.js'

// Environment utilities
export {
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
} from './e2e/index.js'

// Fixtures
export {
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
} from './e2e/index.js'

export type { TestFixtures } from './e2e/index.js'

// ============================================================================
// Integration Test Infrastructure
// ============================================================================

// Classes
export { TestRuntime, TestContext, DOStub } from './integration/index.js'

// Types
export type {
  TestRuntimeConfig,
  MockStorage,
} from './integration/index.js'

// Factory functions
export { createTestRuntime, createTestContext } from './integration/index.js'

// Helper functions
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
} from './integration/index.js'

// ============================================================================
// Load Testing Framework
// ============================================================================

// Classes
export { LoadTester } from './load/index.js'

// Types
export type {
  LoadTestConfig,
  LoadTestResult,
  LatencyMetrics,
  ThroughputMetrics,
  ConnectionPooling,
  ConnectionStats,
  ProgressInfo,
  ErrorInfo,
} from './load/index.js'

// ============================================================================
// Conformance Testing
// ============================================================================

// Classes
export { ConformanceReporter } from './conformance/index.js'

// Types
export type {
  ConformanceTestResult,
  ConformanceReport,
  ReporterOptions,
} from './conformance/index.js'

// Utility functions
export { compareResults, parseConformanceReport } from './conformance/index.js'
