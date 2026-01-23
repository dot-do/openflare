/**
 * @openflare/runtime - Runtime Auto-Detection
 *
 * Automatically detects available runtime executors (workerd, miniflare)
 * and selects the best one based on config preferences.
 *
 * This module provides shared detection utilities used by both the
 * runtime detection system and the MiniflareAdapter.
 */

import * as childProcess from 'child_process';
import { platform } from 'os';

// ============================================================================
// Types
// ============================================================================

/**
 * Supported runtime types
 */
export type RuntimeType = 'workerd' | 'miniflare';

/**
 * Information about a detected runtime
 */
export interface RuntimeInfo {
  path?: string;
  version?: string;
}

/**
 * Result of runtime detection
 */
export interface RuntimeDetectionResult {
  available: RuntimeType[];
  workerd?: RuntimeInfo;
  miniflare?: RuntimeInfo;
}

/**
 * Configuration for runtime selection
 */
export interface RuntimeSelectionConfig {
  prefer?: RuntimeType;
}

// ============================================================================
// Cache
// ============================================================================

let cachedDetectionResult: RuntimeDetectionResult | null = null;

// ============================================================================
// Detection Functions
// ============================================================================

/**
 * Detect workerd binary in PATH
 *
 * This is the canonical implementation of workerd detection, used by both
 * the runtime detection system and the MiniflareAdapter.
 *
 * @returns Runtime info if workerd is found, undefined otherwise
 */
export async function detectWorkerd(): Promise<RuntimeInfo | undefined> {
  try {
    // Use platform-appropriate command (which on Unix, where on Windows)
    const command = platform() === 'win32' ? 'where workerd' : 'which workerd';

    const path = childProcess.execSync(command, { encoding: 'utf8', stdio: 'pipe' })
      .toString()
      .trim()
      .split('\n')[0]; // Take first result if multiple

    if (!path) {
      return undefined;
    }

    // Try to get version
    let version = 'unknown';
    try {
      const versionOutput = childProcess.execSync(`"${path}" --version`, {
        encoding: 'utf8',
        stdio: 'pipe',
      }).toString().trim();

      // Extract version number from output (e.g., "workerd 1.0.0" -> "1.0.0")
      const match = versionOutput.match(/\d+\.\d+\.\d+/);
      if (match) {
        version = match[0];
      }
    } catch {
      // Version detection failed, use "unknown"
    }

    return { path, version };
  } catch (error: any) {
    // Handle various error scenarios gracefully
    if (error.code === 'EACCES' || error.code === 'ENOENT') {
      // Permission denied or command not found - expected when workerd not available
      return undefined;
    }

    // Other errors - workerd not available
    return undefined;
  }
}

/**
 * Check if workerd binary is available in PATH
 *
 * Convenience function that returns a boolean instead of the full RuntimeInfo.
 * Used by MiniflareAdapter for quick availability checks.
 *
 * @returns true if workerd is available
 */
export async function isWorkerdAvailable(): Promise<boolean> {
  const info = await detectWorkerd();
  return info !== undefined;
}

/**
 * Detect miniflare npm package
 *
 * This is the canonical implementation of miniflare detection, used by both
 * the runtime detection system and the MiniflareAdapter.
 *
 * @returns Runtime info if miniflare is found, undefined otherwise
 */
export async function detectMiniflare(): Promise<RuntimeInfo | undefined> {
  try {
    // Try to resolve miniflare package
    const resolvedPath = require.resolve('miniflare');

    if (!resolvedPath) {
      return undefined;
    }

    // Try to get version from package.json
    let version = 'unknown';
    try {
      // Import miniflare package.json to get version
      const packageJsonPath = require.resolve('miniflare/package.json');
      const packageJson = require(packageJsonPath);
      version = packageJson.version || 'unknown';
    } catch {
      // Version detection failed, use "unknown"
    }

    return { path: resolvedPath, version };
  } catch (error: any) {
    // Module not found or corrupted installation
    return undefined;
  }
}

/**
 * Check if miniflare npm package is available
 *
 * Convenience function that returns a boolean instead of the full RuntimeInfo.
 * Used by MiniflareAdapter for quick availability checks.
 *
 * @returns true if miniflare is available
 */
export async function isMiniflareAvailable(): Promise<boolean> {
  const info = await detectMiniflare();
  return info !== undefined;
}

/**
 * Detect all available runtimes
 *
 * Returns a result with priority-ordered list of available runtimes.
 * workerd is prioritized over miniflare by default.
 * Results are cached for performance.
 */
export async function detectAvailableRuntimes(): Promise<RuntimeDetectionResult> {
  // Return cached result if available
  if (cachedDetectionResult) {
    return cachedDetectionResult;
  }

  const result: RuntimeDetectionResult = {
    available: [],
  };

  // Detect workerd (higher priority)
  const workerdInfo = await detectWorkerd();
  if (workerdInfo) {
    result.workerd = workerdInfo;
    result.available.push('workerd');
  }

  // Detect miniflare (lower priority)
  const miniflareInfo = await detectMiniflare();
  if (miniflareInfo) {
    result.miniflare = miniflareInfo;
    result.available.push('miniflare');
  }

  // Cache the result
  cachedDetectionResult = result;

  return result;
}

/**
 * Clear the detection cache
 *
 * Useful when runtime availability may have changed (e.g., after npm install)
 */
detectAvailableRuntimes.clearCache = async (): Promise<void> => {
  cachedDetectionResult = null;
};

// ============================================================================
// Selection Functions
// ============================================================================

/**
 * Select the best runtime based on configuration and availability
 *
 * Priority order:
 * 1. OPENFLARE_RUNTIME environment variable (if set and available)
 * 2. Explicit preference from config (if available)
 * 3. Default priority: workerd > miniflare
 *
 * @param config - Optional configuration specifying runtime preference
 * @returns Selected runtime type, or null if no runtime available
 */
export async function selectBestRuntime(
  config?: RuntimeSelectionConfig
): Promise<RuntimeType | null> {
  const detection = await detectAvailableRuntimes();

  // No runtimes available
  if (detection.available.length === 0) {
    return null;
  }

  // Check environment variable override (highest priority)
  const envOverride = process.env.OPENFLARE_RUNTIME;
  if (envOverride) {
    // Normalize to lowercase for case-insensitive comparison
    const normalizedOverride = envOverride.toLowerCase() as RuntimeType;

    // Validate that the override is a valid runtime type
    if (normalizedOverride === 'workerd' || normalizedOverride === 'miniflare') {
      // Check if the requested runtime is actually available
      if (detection.available.includes(normalizedOverride)) {
        return normalizedOverride;
      }
      // If not available, fall through to normal selection
    }
    // If invalid value, fall through to normal selection
  }

  // Check explicit preference from config
  if (config?.prefer) {
    // Check if preferred runtime is available
    if (detection.available.includes(config.prefer)) {
      return config.prefer;
    }
    // If preferred runtime not available, fall back to first available
  }

  // Return first available runtime (already priority-ordered)
  return detection.available[0] || null;
}
