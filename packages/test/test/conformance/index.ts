/**
 * Conformance Test Infrastructure
 *
 * This module provides factory interfaces and utilities for running conformance tests
 * against both OpenFlare and Cloudflare implementations.
 *
 * Usage:
 * 1. Import the conformance test functions
 * 2. Create a factory for your target (OpenFlare, Cloudflare, or custom)
 * 3. Run tests with the factory
 *
 * @example
 * ```ts
 * import { runDurableObjectStorageConformanceTests } from './do-storage.conformance.test'
 * import { createOpenFlareStorageFactory } from './factories/openflare'
 *
 * const factory = createOpenFlareStorageFactory()
 * runDurableObjectStorageConformanceTests(factory, 'OpenFlare')
 * ```
 */

export * from './do-storage.conformance.test.js'
export * from './kv.conformance.test.js'
export * from './r2.conformance.test.js'

/**
 * Test target types supported by the conformance test infrastructure
 */
export type TestTarget = 'openflare' | 'cloudflare' | 'miniflare' | 'in-memory'

/**
 * Configuration for running tests against a specific target
 */
export interface TargetConfig {
  /** Target name for display in test output */
  name: string
  /** Target type */
  type: TestTarget
  /** Skip tests that are known to fail on this target */
  skipKnownFailures?: boolean
  /** Environment-specific configuration */
  env?: Record<string, string>
}

/**
 * Environment detection utilities
 */
export const Environment = {
  /**
   * Check if running in Cloudflare Workers environment
   */
  isCloudflare(): boolean {
    return typeof (globalThis as any).caches !== 'undefined' &&
           typeof (globalThis as any).HTMLRewriter !== 'undefined'
  },

  /**
   * Check if running in Node.js environment
   */
  isNode(): boolean {
    return typeof process !== 'undefined' &&
           process.versions != null &&
           process.versions.node != null
  },

  /**
   * Get the current environment name
   */
  getCurrentEnvironment(): 'cloudflare' | 'node' | 'browser' | 'unknown' {
    if (this.isCloudflare()) return 'cloudflare'
    if (this.isNode()) return 'node'
    if (typeof window !== 'undefined') return 'browser'
    return 'unknown'
  }
}

/**
 * Test annotations for documenting expected behaviors
 */
export interface TestAnnotation {
  /** Description of the behavior being tested */
  behavior: string
  /** Link to Cloudflare documentation */
  docLink?: string
  /** Whether this behavior differs between OpenFlare and Cloudflare */
  behaviorDiffers?: boolean
  /** Notes about the difference if applicable */
  differenceNotes?: string
}

/**
 * Helper to annotate tests with behavior documentation
 */
export function documentedTest(annotation: TestAnnotation) {
  return function decorator(target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value
    descriptor.value = function (...args: any[]) {
      // Could log annotation info during test run
      return originalMethod.apply(this, args)
    }
    return descriptor
  }
}

/**
 * Test filter for selecting which tests to run
 */
export interface TestFilter {
  /** Only run tests matching these patterns */
  include?: string[]
  /** Skip tests matching these patterns */
  exclude?: string[]
  /** Only run tests marked as critical */
  onlyCritical?: boolean
}

/**
 * Apply a test filter to determine if a test should run
 */
export function shouldRunTest(testName: string, filter?: TestFilter): boolean {
  if (!filter) return true

  if (filter.include && filter.include.length > 0) {
    const matches = filter.include.some(pattern =>
      testName.includes(pattern) || new RegExp(pattern).test(testName)
    )
    if (!matches) return false
  }

  if (filter.exclude && filter.exclude.length > 0) {
    const excluded = filter.exclude.some(pattern =>
      testName.includes(pattern) || new RegExp(pattern).test(testName)
    )
    if (excluded) return false
  }

  return true
}
