/**
 * Environment Configuration Helpers
 *
 * Provides utilities for managing test environment configuration:
 * - Environment variable management
 * - Target-specific configuration
 * - Feature flags
 * - Test mode detection
 *
 * @module
 */

import type { TestTarget } from '../runners/index.js'

/**
 * Environment variable values that can be set.
 */
export type EnvValue = string | number | boolean | undefined

/**
 * Configuration for a test environment.
 */
export interface TestEnvConfig {
  /** Environment name (e.g., 'test', 'integration', 'e2e') */
  name: string
  /** Target runtime */
  target: TestTarget
  /** Base URL for API calls */
  baseUrl?: string
  /** Timeout settings in milliseconds */
  timeouts?: {
    /** Default test timeout (default: 10000) */
    default?: number
    /** Long-running test timeout (default: 60000) */
    long?: number
    /** Network request timeout (default: 5000) */
    network?: number
  }
  /** Feature flags for conditional test execution */
  features?: Record<string, boolean>
  /** Custom environment variables */
  env?: Record<string, EnvValue>
}

/**
 * Saved environment state for restoration.
 */
interface SavedEnv {
  [key: string]: string | undefined
}

/**
 * Manages test environment configuration.
 *
 * Provides a structured way to:
 * - Set and restore environment variables
 * - Configure target-specific settings
 * - Check feature flags
 * - Detect test execution context
 *
 * @example
 * ```ts
 * const env = new TestEnvironment({
 *   name: 'e2e',
 *   target: 'openflare',
 *   baseUrl: 'http://localhost:8787',
 *   features: {
 *     websockets: true,
 *     hibernation: false,
 *   },
 * })
 *
 * // Apply environment
 * env.apply()
 *
 * // Check features
 * if (env.hasFeature('websockets')) {
 *   // Run websocket tests
 * }
 *
 * // Restore original environment
 * env.restore()
 * ```
 */
export class TestEnvironment {
  private config: Required<TestEnvConfig>
  private savedEnv: SavedEnv = {}
  private applied = false

  /**
   * Creates a new test environment configuration.
   *
   * @param config - Environment configuration
   */
  constructor(config: TestEnvConfig) {
    this.config = {
      name: config.name,
      target: config.target,
      baseUrl: config.baseUrl ?? '',
      timeouts: {
        default: config.timeouts?.default ?? 10000,
        long: config.timeouts?.long ?? 60000,
        network: config.timeouts?.network ?? 5000,
      },
      features: config.features ?? {},
      env: config.env ?? {},
    }
  }

  /**
   * Gets the environment name.
   */
  getName(): string {
    return this.config.name
  }

  /**
   * Gets the target runtime.
   */
  getTarget(): TestTarget {
    return this.config.target
  }

  /**
   * Gets the base URL for API calls.
   */
  getBaseUrl(): string {
    return this.config.baseUrl
  }

  /**
   * Gets timeout settings.
   */
  getTimeouts(): { default: number; long: number; network: number } {
    return {
      default: this.config.timeouts.default ?? 10000,
      long: this.config.timeouts.long ?? 60000,
      network: this.config.timeouts.network ?? 5000,
    }
  }

  /**
   * Gets the default timeout.
   */
  getDefaultTimeout(): number {
    return this.config.timeouts.default ?? 10000
  }

  /**
   * Gets the long timeout for slow tests.
   */
  getLongTimeout(): number {
    return this.config.timeouts.long ?? 60000
  }

  /**
   * Gets the network timeout.
   */
  getNetworkTimeout(): number {
    return this.config.timeouts.network ?? 5000
  }

  /**
   * Checks if a feature is enabled.
   *
   * @param feature - Feature name to check
   * @returns True if feature is enabled, false otherwise
   */
  hasFeature(feature: string): boolean {
    return this.config.features[feature] === true
  }

  /**
   * Gets all enabled features.
   *
   * @returns Array of enabled feature names
   */
  getEnabledFeatures(): string[] {
    return Object.entries(this.config.features)
      .filter(([, enabled]) => enabled)
      .map(([name]) => name)
  }

  /**
   * Sets a feature flag.
   *
   * @param feature - Feature name
   * @param enabled - Whether the feature is enabled
   */
  setFeature(feature: string, enabled: boolean): void {
    this.config.features[feature] = enabled
  }

  /**
   * Gets a custom environment variable value.
   *
   * @param key - Environment variable name
   * @returns The value, or undefined if not set
   */
  getEnv(key: string): EnvValue {
    return this.config.env[key]
  }

  /**
   * Sets a custom environment variable.
   *
   * @param key - Environment variable name
   * @param value - Value to set
   */
  setEnv(key: string, value: EnvValue): void {
    this.config.env[key] = value
  }

  /**
   * Applies the environment configuration to process.env.
   *
   * Saves the current environment state for later restoration.
   */
  apply(): void {
    if (this.applied) {
      return
    }

    // Save current environment
    for (const key of Object.keys(this.config.env)) {
      this.savedEnv[key] = process.env[key]
    }

    // Apply new environment
    for (const [key, value] of Object.entries(this.config.env)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = String(value)
      }
    }

    // Set standard test environment variables
    this.savedEnv['NODE_ENV'] = process.env.NODE_ENV
    this.savedEnv['OPENFLARE_TEST_TARGET'] = process.env.OPENFLARE_TEST_TARGET
    this.savedEnv['OPENFLARE_TEST_ENV'] = process.env.OPENFLARE_TEST_ENV

    process.env.NODE_ENV = 'test'
    process.env.OPENFLARE_TEST_TARGET = this.config.target
    process.env.OPENFLARE_TEST_ENV = this.config.name

    this.applied = true
  }

  /**
   * Restores the original environment state.
   */
  restore(): void {
    if (!this.applied) {
      return
    }

    // Restore saved environment
    for (const [key, value] of Object.entries(this.savedEnv)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }

    this.savedEnv = {}
    this.applied = false
  }

  /**
   * Exports the configuration as a plain object.
   */
  toJSON(): TestEnvConfig {
    return {
      name: this.config.name,
      target: this.config.target,
      baseUrl: this.config.baseUrl || undefined,
      timeouts: this.config.timeouts,
      features: { ...this.config.features },
      env: { ...this.config.env },
    }
  }
}

/**
 * Creates a test environment with the given configuration.
 *
 * @param config - Environment configuration
 * @returns New TestEnvironment instance
 */
export function createEnvironment(config: TestEnvConfig): TestEnvironment {
  return new TestEnvironment(config)
}

/**
 * Creates a test environment for the openflare target.
 *
 * @param overrides - Optional configuration overrides
 * @returns Configured TestEnvironment for openflare
 */
export function createOpenflareEnv(overrides: Partial<TestEnvConfig> = {}): TestEnvironment {
  return new TestEnvironment({
    name: 'openflare-e2e',
    target: 'openflare',
    baseUrl: 'http://localhost:8787',
    features: {
      durableObjects: true,
      websockets: true,
      hibernation: false,
      alarms: true,
      sql: true,
    },
    ...overrides,
  })
}

/**
 * Creates a test environment for the miniflare target.
 *
 * @param overrides - Optional configuration overrides
 * @returns Configured TestEnvironment for miniflare
 */
export function createMiniflareEnv(overrides: Partial<TestEnvConfig> = {}): TestEnvironment {
  return new TestEnvironment({
    name: 'miniflare-e2e',
    target: 'miniflare',
    baseUrl: 'http://localhost:8787',
    features: {
      durableObjects: true,
      websockets: true,
      hibernation: true,
      alarms: true,
      sql: true,
    },
    ...overrides,
  })
}

/**
 * Creates a test environment for the cloudflare target.
 *
 * @param overrides - Optional configuration overrides
 * @returns Configured TestEnvironment for cloudflare
 */
export function createCloudflareEnv(overrides: Partial<TestEnvConfig> = {}): TestEnvironment {
  return new TestEnvironment({
    name: 'cloudflare-e2e',
    target: 'cloudflare',
    baseUrl: process.env.CLOUDFLARE_WORKER_URL ?? '',
    features: {
      durableObjects: true,
      websockets: true,
      hibernation: true,
      alarms: true,
      sql: true,
    },
    ...overrides,
  })
}

/**
 * Detects the current test environment from process.env.
 *
 * @returns The detected TestTarget, or undefined if not in a test environment
 */
export function detectTestTarget(): TestTarget | undefined {
  const target = process.env.OPENFLARE_TEST_TARGET
  if (target === 'openflare' || target === 'miniflare' || target === 'cloudflare' || target === 'workerd') {
    return target
  }
  return undefined
}

/**
 * Checks if we're running in a test environment.
 *
 * @returns True if NODE_ENV is 'test' or OPENFLARE_TEST_ENV is set
 */
export function isTestEnvironment(): boolean {
  return process.env.NODE_ENV === 'test' || !!process.env.OPENFLARE_TEST_ENV
}

/**
 * Checks if we're running in CI.
 *
 * @returns True if running in a CI environment
 */
export function isCI(): boolean {
  return !!(
    process.env.CI ||
    process.env.GITHUB_ACTIONS ||
    process.env.GITLAB_CI ||
    process.env.CIRCLECI ||
    process.env.TRAVIS
  )
}

/**
 * Runs a function with temporarily modified environment variables.
 *
 * @param envOverrides - Environment variables to set
 * @param fn - Function to run
 * @returns Result of the function
 *
 * @example
 * ```ts
 * const result = await withEnv({ DEBUG: 'true' }, async () => {
 *   // process.env.DEBUG is 'true' here
 *   return await someOperation()
 * })
 * // process.env.DEBUG is restored to original value
 * ```
 */
export async function withEnv<T>(
  envOverrides: Record<string, EnvValue>,
  fn: () => T | Promise<T>
): Promise<T> {
  const saved: SavedEnv = {}

  // Save and apply
  for (const [key, value] of Object.entries(envOverrides)) {
    saved[key] = process.env[key]
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = String(value)
    }
  }

  try {
    return await fn()
  } finally {
    // Restore
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

/**
 * Gets a required environment variable or throws.
 *
 * @param key - Environment variable name
 * @param message - Optional error message
 * @returns The environment variable value
 * @throws Error if the variable is not set
 */
export function requireEnv(key: string, message?: string): string {
  const value = process.env[key]
  if (!value) {
    throw new Error(message ?? `Required environment variable ${key} is not set`)
  }
  return value
}

/**
 * Gets an environment variable with a default value.
 *
 * @param key - Environment variable name
 * @param defaultValue - Default value if not set
 * @returns The environment variable value or default
 */
export function getEnvOrDefault(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue
}

/**
 * Parses an environment variable as a boolean.
 *
 * @param key - Environment variable name
 * @param defaultValue - Default value if not set (default: false)
 * @returns True if the value is 'true', '1', or 'yes' (case-insensitive)
 */
export function getEnvBool(key: string, defaultValue: boolean = false): boolean {
  const value = process.env[key]
  if (value === undefined) {
    return defaultValue
  }
  return ['true', '1', 'yes'].includes(value.toLowerCase())
}

/**
 * Parses an environment variable as a number.
 *
 * @param key - Environment variable name
 * @param defaultValue - Default value if not set or invalid
 * @returns The parsed number or default
 */
export function getEnvNumber(key: string, defaultValue: number): number {
  const value = process.env[key]
  if (value === undefined) {
    return defaultValue
  }
  const parsed = Number(value)
  return Number.isNaN(parsed) ? defaultValue : parsed
}
