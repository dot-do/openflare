/**
 * WPT Test Harness - Parse and execute Web Platform Tests
 *
 * Provides functionality for parsing WPT HTML test files, extracting test cases,
 * and generating executable bundles. Follows the Deno wpt.ts model for test
 * discovery and execution.
 *
 * @module
 */

import { parseHTML } from 'linkedom'
import { promises as fs } from 'node:fs'
import { join, dirname } from 'node:path'
import { glob } from 'glob'

/**
 * Represents a script element extracted from a WPT HTML file.
 * Can be either an inline script with content or an external script with a src URL.
 */
export interface WPTScript {
  /** Script source code (empty string for external scripts until fetched) */
  content: string
  /** Source URL for external scripts, undefined for inline scripts */
  src?: string
  /** True if this is an inline script, false for external scripts */
  inline: boolean
}

/**
 * Represents a parsed WPT HTML test file with all extracted information.
 * Contains scripts, metadata, and configuration needed to run the tests.
 */
export interface WPTTestFile {
  /** Relative path to the test file from the WPT root */
  path: string
  /** Test title extracted from the <title> element */
  title: string
  /** Extracted scripts in document order */
  scripts: WPTScript[]
  /** Test timeout setting: 'default' (10s) or 'long' (60s) */
  timeout: 'default' | 'long'
  /** Additional metadata from <meta> tags (e.g., variant, timeout) */
  metadata: Record<string, string>
}

/**
 * Represents a single test case extracted from a WPT test file.
 * Contains the test name and metadata about how to execute it.
 */
export interface WPTTestCase {
  /** Test case name as specified in the test() call */
  name: string
  /** Test function body (may be empty if not extracted) */
  fn: string
  /** True if this is an async_test or promise_test */
  async: boolean
  /** Test-specific timeout in milliseconds, overrides file-level timeout */
  timeout?: number
}

/**
 * Options for parsing WPT test files.
 */
export interface ParseOptions {
  /** Base URL for resolving relative external script paths */
  baseUrl?: string
  /** Whether to fetch external script content (not yet implemented) */
  fetchScripts?: boolean
}

/**
 * Options for configuring the WPT harness.
 */
export interface WPTHarnessOptions {
  /** Root directory containing WPT test files */
  wptRoot?: string
  /** Enable caching of parsed test files (default: true) */
  enableCache?: boolean
  /** Maximum number of cached entries (default: 1000) */
  cacheSize?: number
}

/**
 * Cache entry for a parsed WPT test file.
 * @internal
 */
interface CacheEntry {
  /** The parsed test file */
  testFile: WPTTestFile
  /** File modification time when cached */
  mtime: number
}

/**
 * WPT Test Harness for parsing and bundling Web Platform Tests.
 *
 * Provides methods for parsing WPT HTML files, extracting test cases,
 * generating executable bundles, and listing available tests.
 *
 * Features:
 * - Caching of parsed test files for improved performance
 * - Automatic cache invalidation based on file modification time
 * - Support for test file patterns and discovery
 *
 * @example
 * ```ts
 * const harness = new WPTHarness({ wptRoot: './test_utils/wpt' })
 * const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
 * const bundle = harness.generateBundle(testFile)
 * ```
 *
 * @example
 * ```ts
 * // Disable caching for development
 * const harness = new WPTHarness({ enableCache: false })
 * ```
 */
export class WPTHarness {
  private wptRoot: string
  private enableCache: boolean
  private cacheSize: number
  private cache: Map<string, CacheEntry> = new Map()

  /**
   * Creates a new WPT harness instance.
   *
   * @param options - Configuration options for the harness
   * @param options.wptRoot - Root directory containing WPT files (default: './test_utils/wpt')
   * @param options.enableCache - Enable parsed file caching (default: true)
   * @param options.cacheSize - Maximum cache entries (default: 1000)
   */
  constructor(options?: WPTHarnessOptions) {
    this.wptRoot = options?.wptRoot ?? './test_utils/wpt'
    this.enableCache = options?.enableCache ?? true
    this.cacheSize = options?.cacheSize ?? 1000
  }

  /**
   * Clears the parsed file cache.
   * Useful when files have been modified and you want to force re-parsing.
   */
  clearCache(): void {
    this.cache.clear()
  }

  /**
   * Gets the current cache size.
   * @returns The number of cached entries
   */
  getCacheSize(): number {
    return this.cache.size
  }

  /**
   * Parses a WPT HTML test file and extracts scripts, metadata, and test configuration.
   *
   * Uses caching to avoid re-parsing unchanged files. The cache is automatically
   * invalidated when the file's modification time changes.
   *
   * @param path - Relative path to the test file from the WPT root (may include query params)
   * @param options - Optional parsing options
   * @returns The parsed test file with scripts and metadata
   * @throws Error if the file cannot be read
   *
   * @example
   * ```ts
   * const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
   * console.log(testFile.title, testFile.scripts.length)
   * ```
   */
  async parseTestFile(path: string, options?: ParseOptions): Promise<WPTTestFile> {
    // Handle query params in path
    const [basePath] = path.split('?')
    const fullPath = join(this.wptRoot, basePath)

    // Check cache first (using full path including query params as cache key)
    if (this.enableCache) {
      const cached = await this.getCachedEntry(path, fullPath)
      if (cached) {
        // Clone and apply options if needed
        if (options?.baseUrl) {
          const cloned = this.cloneTestFile(cached)
          for (const script of cloned.scripts) {
            if (script.src) {
              script.src = resolveScriptSrc(script.src, options.baseUrl)
            }
          }
          return cloned
        }
        return cached
      }
    }

    let html: string
    let mtime: number
    try {
      const [content, stats] = await Promise.all([
        fs.readFile(fullPath, 'utf-8'),
        fs.stat(fullPath)
      ])
      html = content
      mtime = stats.mtimeMs
    } catch (err) {
      throw new Error(`Failed to read test file: ${fullPath}`)
    }

    const parsed = parseWPTHtml(html)
    const timeout = parsed.metadata['timeout'] === 'long' ? 'long' : 'default'

    const testFile: WPTTestFile = {
      path,
      title: parsed.title,
      scripts: parsed.scripts,
      timeout,
      metadata: parsed.metadata,
    }

    // Cache the result (without URL resolution applied)
    if (this.enableCache) {
      this.setCacheEntry(path, testFile, mtime)
    }

    // Resolve script URLs if baseUrl is provided
    if (options?.baseUrl) {
      const cloned = this.cloneTestFile(testFile)
      for (const script of cloned.scripts) {
        if (script.src) {
          script.src = resolveScriptSrc(script.src, options.baseUrl)
        }
      }
      return cloned
    }

    return testFile
  }

  /**
   * Gets a cached entry if it exists and is still valid.
   * @internal
   */
  private async getCachedEntry(path: string, fullPath: string): Promise<WPTTestFile | null> {
    const entry = this.cache.get(path)
    if (!entry) return null

    try {
      const stats = await fs.stat(fullPath)
      if (stats.mtimeMs === entry.mtime) {
        return entry.testFile
      }
      // File changed, invalidate cache
      this.cache.delete(path)
    } catch {
      // File no longer exists, invalidate cache
      this.cache.delete(path)
    }
    return null
  }

  /**
   * Sets a cache entry, evicting oldest entries if necessary.
   * @internal
   */
  private setCacheEntry(path: string, testFile: WPTTestFile, mtime: number): void {
    // Evict oldest entries if cache is full (FIFO strategy)
    if (this.cache.size >= this.cacheSize) {
      const firstKey = this.cache.keys().next().value
      if (firstKey) {
        this.cache.delete(firstKey)
      }
    }
    this.cache.set(path, { testFile, mtime })
  }

  /**
   * Creates a deep clone of a test file for safe modification.
   * @internal
   */
  private cloneTestFile(testFile: WPTTestFile): WPTTestFile {
    return {
      ...testFile,
      scripts: testFile.scripts.map(s => ({ ...s })),
      metadata: { ...testFile.metadata },
    }
  }

  /**
   * Extracts individual test cases from a parsed WPT test file.
   *
   * Parses inline scripts to find test(), async_test(), and promise_test() calls
   * and extracts their names and configuration. This is useful for:
   * - Generating timeout fallback cases
   * - Pre-counting expected tests
   * - Filtering tests by name
   *
   * @param testFile - The parsed test file to extract cases from
   * @returns Array of extracted test cases with names and async status
   *
   * @example
   * ```ts
   * const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
   * const testCases = harness.extractTestCases(testFile)
   * console.log(`Found ${testCases.length} test cases`)
   * ```
   */
  extractTestCases(testFile: WPTTestFile): WPTTestCase[] {
    const testCases: WPTTestCase[] = []

    for (const script of testFile.scripts) {
      if (!script.inline || !script.content) continue

      const content = script.content

      // Simple approach: Find all test function calls and extract the test name argument
      // Pattern: test_function(..., "name") or test_function(..., 'name')
      // We look for: test(, async_test(, promise_test(

      // Find all potential test names by looking for string literals after commas
      // that are followed by ) or , {
      const testNamePattern = /\b(test|async_test|promise_test)\s*\(/g
      let funcMatch

      while ((funcMatch = testNamePattern.exec(content)) !== null) {
        const funcName = funcMatch[1]
        const startPos = funcMatch.index + funcMatch[0].length

        // Now we need to find the test name - it's the second argument
        // Look for the pattern: ..., "name") or ..., "name", {...})
        // We search from the function start for the pattern , "..." or , '...'
        const remaining = content.slice(startPos)

        // Find quoted string that comes after a comma (the test name)
        const nameMatch = remaining.match(/,\s*["']([^"']+)["']/)
        if (nameMatch) {
          const name = nameMatch[1]
          const isAsync = funcName === 'async_test' || funcName === 'promise_test'

          // Check for timeout in options
          let timeout: number | undefined
          const timeoutMatch = remaining.match(/,\s*\{[^}]*timeout\s*:\s*(\d+)/)
          if (timeoutMatch) {
            timeout = parseInt(timeoutMatch[1], 10)
          }

          // Avoid duplicates
          if (!testCases.some(tc => tc.name === name)) {
            testCases.push({
              name,
              fn: '',
              async: isAsync,
              timeout,
            })
          }
        }
      }
    }

    return testCases
  }

  /**
   * Generates an executable JavaScript bundle from a parsed test file.
   *
   * The bundle includes:
   * - A testharness.js shim with assertion functions
   * - All inline scripts from the test file concatenated in order
   * - Result reporting hooks for capturing test outcomes
   *
   * The bundle is wrapped in an IIFE for isolation and can be executed
   * directly in a JavaScript runtime.
   *
   * @param testFile - The parsed test file to generate a bundle from
   * @returns Executable JavaScript code as a string
   *
   * @example
   * ```ts
   * const testFile = await harness.parseTestFile('url/url-constructor.any.html')
   * const bundle = harness.generateBundle(testFile)
   * // Execute bundle and collect results
   * ```
   */
  generateBundle(testFile: WPTTestFile): string {
    const harness = getTestHarnessShim()
    const scripts = testFile.scripts
      .filter(s => s.inline && s.content)
      .map(s => s.content)
      .join('\n\n')

    return `(async function() {
${harness}

// Test scripts
${scripts}

// Wait for all pending promise tests to complete
if (__pendingPromises.length > 0) {
  await Promise.all(__pendingPromises);
}

return __testResults;
})();`
  }

  /**
   * Lists all test files in the WPT root, optionally filtered by a glob pattern.
   *
   * Discovers files matching the WPT naming conventions:
   * - *.any.html - Tests that run in any context
   * - *.window.html - Tests that require a window context
   * - *.worker.html - Tests that run in a worker context
   *
   * @param pattern - Optional glob pattern to filter results (e.g., 'fetch/*', 'url/**')
   * @returns Array of relative file paths from the WPT root
   *
   * @example
   * ```ts
   * // List all tests
   * const allTests = await harness.listTests()
   *
   * // List only fetch tests
   * const fetchTests = await harness.listTests('fetch/*')
   * ```
   */
  async listTests(pattern?: string): Promise<string[]> {
    // First, get all test files
    const allFilesPattern = join(this.wptRoot, '**/*.{any,window,worker}.html')
    const allFiles = await glob(allFilesPattern, { nodir: true })

    // Convert to relative paths from wptRoot
    const wptRootNormalized = this.wptRoot.replace(/\\/g, '/')
    const relativePaths = allFiles.map(f => {
      const normalized = f.replace(/\\/g, '/')
      return normalized.replace(wptRootNormalized + '/', '')
    })

    // If no pattern, return all files
    if (!pattern) {
      return relativePaths
    }

    // Filter by pattern - convert glob pattern to regex
    // Pattern like "fetch/*" should match paths starting with "fetch/"
    let regexPattern = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')  // Escape special regex chars
      .replace(/\*\*/g, '<<<GLOBSTAR>>>')
      .replace(/\*/g, '.*')
      .replace(/<<<GLOBSTAR>>>/g, '.*')

    const regex = new RegExp(`^${regexPattern}`)
    return relativePaths.filter(p => regex.test(p))
  }
}

/**
 * Parses WPT HTML content and extracts script elements, title, and metadata.
 *
 * This is a lower-level function used by WPTHarness.parseTestFile(). It handles:
 * - Extracting the <title> element text
 * - Extracting <meta> tags with name/content attributes
 * - Extracting <script> elements (both inline and external)
 * - Filtering out non-JavaScript script types
 *
 * @param html - Raw HTML content to parse
 * @returns Object containing scripts array, title string, and metadata object
 *
 * @example
 * ```ts
 * const html = await fs.readFile('test.html', 'utf-8')
 * const { scripts, title, metadata } = parseWPTHtml(html)
 * ```
 */
export function parseWPTHtml(html: string): { scripts: WPTScript[]; title: string; metadata: Record<string, string> } {
  const { document } = parseHTML(html)

  // Extract title
  const titleEl = document.querySelector('title')
  const title = titleEl?.textContent?.trim() ?? ''

  // Extract metadata from meta tags
  const metadata: Record<string, string> = {}
  const metaTags = document.querySelectorAll('meta[name]')
  for (const meta of metaTags) {
    const name = meta.getAttribute('name')
    const content = meta.getAttribute('content')
    if (name && content) {
      metadata[name] = content
    }
  }

  // Extract scripts in order
  const scripts: WPTScript[] = []
  const scriptElements = document.querySelectorAll('script')

  for (const script of scriptElements) {
    const type = script.getAttribute('type')

    // Skip non-JavaScript scripts (except module which is valid JS)
    if (type && type !== 'text/javascript' && type !== 'module' && type !== 'application/javascript') {
      continue
    }

    const src = script.getAttribute('src')

    if (src) {
      // External script
      scripts.push({
        content: '',
        src,
        inline: false,
      })
    } else {
      // Inline script
      const content = script.textContent ?? ''
      scripts.push({
        content,
        inline: true,
      })
    }
  }

  return { scripts, title, metadata }
}

/**
 * Resolves a script src attribute relative to a base URL.
 *
 * Handles various path formats:
 * - Full URLs (https://...) - returned as-is
 * - Absolute paths (/resources/...) - resolved against base origin
 * - Relative paths (./foo.js, ../bar.js) - resolved against base URL directory
 *
 * @param src - The script src attribute value
 * @param baseUrl - The base URL to resolve against
 * @returns The fully resolved URL string
 *
 * @example
 * ```ts
 * resolveScriptSrc('./test.js', 'https://wpt.live/fetch/api/')
 * // Returns: 'https://wpt.live/fetch/api/test.js'
 *
 * resolveScriptSrc('/resources/testharness.js', 'https://wpt.live/fetch/')
 * // Returns: 'https://wpt.live/resources/testharness.js'
 * ```
 */
export function resolveScriptSrc(src: string, baseUrl: string): string {
  // If src is already a full URL, return as-is
  if (src.startsWith('http://') || src.startsWith('https://')) {
    return src
  }

  try {
    const base = new URL(baseUrl)

    // Handle absolute paths (starting with /)
    if (src.startsWith('/')) {
      return `${base.origin}${src}`
    }

    // Handle relative paths
    // Get the directory of the base URL path
    let basePath: string
    if (base.pathname.endsWith('/')) {
      basePath = base.pathname
    } else {
      // Use dirname but handle the case where it returns '/'
      const dir = dirname(base.pathname)
      basePath = dir === '/' ? '/' : dir + '/'
    }

    const resolved = new URL(src, `${base.origin}${basePath}`)
    return resolved.href
  } catch {
    // If URL parsing fails, return original
    return src
  }
}

/**
 * Generates the testharness.js shim for running WPT tests.
 *
 * The shim provides implementations of:
 * - Assertion functions (assert_true, assert_equals, assert_throws, etc.)
 * - Test registration functions (test, async_test, promise_test)
 * - Result reporting via __reportResult callback
 *
 * @returns JavaScript code string containing the harness shim
 * @internal
 */
function getTestHarnessShim(): string {
  return `
// WPT testharness.js shim
const __testResults = [];
const __pendingPromises = [];
let __currentTest = null;

function __reportResult(name, status, message) {
  __testResults.push({ name, status, message });
  if (typeof __onTestComplete === 'function') {
    __onTestComplete({ name, status, message });
  }
}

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

function assert_array_equals(actual, expected, description) {
  if (!Array.isArray(actual) || !Array.isArray(expected)) {
    throw new AssertionError(\`assert_array_equals: expected arrays. \${description || ''}\`);
  }
  if (actual.length !== expected.length) {
    throw new AssertionError(\`assert_array_equals: length mismatch. \${description || ''}\`);
  }
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== expected[i]) {
      throw new AssertionError(\`assert_array_equals: mismatch at index \${i}. \${description || ''}\`);
    }
  }
}

function assert_throws(expected, fn, description) {
  let threw = false;
  try {
    fn();
  } catch (e) {
    threw = true;
    if (expected && expected.name && e.name !== expected.name) {
      throw new AssertionError(\`assert_throws: expected \${expected.name} but got \${e.name}. \${description || ''}\`);
    }
  }
  if (!threw) {
    throw new AssertionError(\`assert_throws: expected exception. \${description || ''}\`);
  }
}

function assert_throws_exactly(expected, fn, description) {
  assert_throws(expected, fn, description);
}

function assert_throws_js(errorType, fn, description) {
  let threw = false;
  try {
    fn();
  } catch (e) {
    threw = true;
    if (!(e instanceof errorType)) {
      throw new AssertionError(\`assert_throws_js: expected \${errorType.name} but got \${e.constructor.name}. \${description || ''}\`);
    }
  }
  if (!threw) {
    throw new AssertionError(\`assert_throws_js: expected exception. \${description || ''}\`);
  }
}

function assert_throws_dom(name, fn, description) {
  assert_throws({ name }, fn, description);
}

function assert_unreached(description) {
  throw new AssertionError(\`assert_unreached: \${description || 'should not reach this point'}\`);
}

function assert_regexp_match(actual, expected, description) {
  if (!expected.test(actual)) {
    throw new AssertionError(\`assert_regexp_match: \${actual} did not match \${expected}. \${description || ''}\`);
  }
}

function assert_class_string(object, expected, description) {
  const actual = Object.prototype.toString.call(object);
  const expectedStr = \`[object \${expected}]\`;
  if (actual !== expectedStr) {
    throw new AssertionError(\`assert_class_string: expected \${expectedStr} but got \${actual}. \${description || ''}\`);
  }
}

function test(fn, name, options) {
  const timeout = options?.timeout;
  try {
    fn();
    __reportResult(name, 'pass');
  } catch (e) {
    __reportResult(name, 'fail', e.message);
  }
}

function async_test(fn, name, options) {
  const timeout = options?.timeout ?? 10000;
  let resolveFn;
  let completed = false;

  const p = new Promise((resolve) => {
    resolveFn = resolve;
    // Timeout handling
    setTimeout(() => {
      if (!completed) {
        completed = true;
        __reportResult(name, 'timeout', 'Test timed out');
        resolve();
      }
    }, timeout);
  });
  __pendingPromises.push(p);

  const t = {
    done: () => {
      if (!completed) {
        completed = true;
        __reportResult(name, 'pass');
        resolveFn();
      }
    },
    step: (stepFn) => {
      try {
        stepFn();
      } catch (e) {
        if (!completed) {
          completed = true;
          __reportResult(name, 'fail', e.message);
          resolveFn();
        }
      }
    },
    step_func: (stepFn) => {
      return (...args) => {
        try {
          return stepFn(...args);
        } catch (e) {
          if (!completed) {
            completed = true;
            __reportResult(name, 'fail', e.message);
            resolveFn();
          }
        }
      };
    },
    step_func_done: (stepFn) => {
      return (...args) => {
        try {
          stepFn?.(...args);
          if (!completed) {
            completed = true;
            __reportResult(name, 'pass');
            resolveFn();
          }
        } catch (e) {
          if (!completed) {
            completed = true;
            __reportResult(name, 'fail', e.message);
            resolveFn();
          }
        }
      };
    },
    unreached_func: (description) => {
      return () => {
        if (!completed) {
          completed = true;
          __reportResult(name, 'fail', \`unreached: \${description}\`);
          resolveFn();
        }
      };
    },
    add_cleanup: () => {},
  };

  try {
    fn(t);
  } catch (e) {
    if (!completed) {
      completed = true;
      __reportResult(name, 'fail', e.message);
      resolveFn();
    }
  }

  return p;
}

function promise_test(fn, name, options) {
  const timeout = options?.timeout ?? 10000;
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
  __pendingPromises.push(p);
  return p;
}

function setup(options) {
  // Setup function - configure test harness options
}

function done() {
  // All tests complete
}

function promise_rejects_js(t, type, promise, description) {
  return promise.then(
    () => {
      throw new AssertionError(\`promise_rejects_js: expected rejection. \${description || ''}\`);
    },
    (e) => {
      if (!(e instanceof type)) {
        throw new AssertionError(\`promise_rejects_js: expected \${type.name} but got \${e.constructor.name}. \${description || ''}\`);
      }
    }
  );
}

function promise_rejects_dom(t, name, promise, description) {
  return promise.then(
    () => {
      throw new AssertionError(\`promise_rejects_dom: expected rejection. \${description || ''}\`);
    },
    (e) => {
      if (e.name !== name) {
        throw new AssertionError(\`promise_rejects_dom: expected \${name} but got \${e.name}. \${description || ''}\`);
      }
    }
  );
}

function promise_rejects_exactly(t, expected, promise, description) {
  return promise.then(
    () => {
      throw new AssertionError(\`promise_rejects_exactly: expected rejection. \${description || ''}\`);
    },
    (e) => {
      if (e !== expected) {
        throw new AssertionError(\`promise_rejects_exactly: expected exact error. \${description || ''}\`);
      }
    }
  );
}
`
}
