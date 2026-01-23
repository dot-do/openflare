/**
 * Conformance Worker Template
 *
 * A Cloudflare Worker that receives and executes test bundles for WPT conformance testing.
 * Deploy this worker to Cloudflare and use its URL with CloudflareRemoteExecutor.
 *
 * Features:
 * - Receives test bundles via POST request
 * - Executes using AsyncFunction in isolated scope
 * - Returns TestResult[] as JSON
 * - Handles timeouts and execution errors
 *
 * @example Deployment:
 * ```bash
 * # Create wrangler.toml:
 * # name = "conformance-worker"
 * # main = "conformance-worker.ts"
 * # compatibility_date = "2024-01-01"
 *
 * wrangler deploy
 * ```
 *
 * @example Usage:
 * ```ts
 * const executor = new CloudflareRemoteExecutor({
 *   workerUrl: 'https://conformance-worker.your-account.workers.dev',
 * })
 * ```
 *
 * @module
 */

/**
 * Test bundle received from the executor.
 */
interface TestBundle {
  code: string
  timeout?: number
  metadata?: Record<string, unknown>
}

/**
 * Individual test result.
 */
interface TestCaseResult {
  name: string
  status: 'pass' | 'fail' | 'skip' | 'timeout'
  message?: string
  duration?: number
}

/**
 * Response sent back to the executor.
 */
interface ConformanceResponse {
  success: boolean
  results: TestCaseResult[]
  error?: string
  duration?: number
}

export default {
  async fetch(request: Request): Promise<Response> {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, CF-Account-ID',
          'Access-Control-Max-Age': '86400',
        },
      })
    }

    // Only accept POST requests
    if (request.method !== 'POST') {
      return jsonResponse({
        success: false,
        results: [],
        error: 'Method not allowed. Use POST.',
      }, 405)
    }

    const startTime = Date.now()

    try {
      // Parse the request body
      const bundle = await request.json() as TestBundle

      if (!bundle.code || typeof bundle.code !== 'string') {
        return jsonResponse({
          success: false,
          results: [],
          error: 'Invalid request: code must be a non-empty string',
        }, 400)
      }

      const timeout = bundle.timeout ?? 30000

      // Execute the test bundle
      const results = await executeBundle(bundle.code, timeout)

      return jsonResponse({
        success: true,
        results,
        duration: Date.now() - startTime,
      })

    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      return jsonResponse({
        success: false,
        results: [],
        error: `Execution error: ${error}`,
        duration: Date.now() - startTime,
      }, 500)
    }
  },
}

/**
 * Creates a JSON response with CORS headers.
 */
function jsonResponse(data: ConformanceResponse, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  })
}

/**
 * Executes a test bundle and returns the results.
 */
async function executeBundle(code: string, timeout: number): Promise<TestCaseResult[]> {
  // The bundle might already include the harness or need one
  const hasHarness = code.includes('__reportResult') || code.includes('__testResults')

  const wrappedCode = hasHarness
    ? wrapBundleWithExternalCapture(code, timeout)
    : wrapBundleWithHarness(code, timeout)

  // Use AsyncFunction constructor to execute in isolated scope
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor as new (arg: string) => () => Promise<TestCaseResult[]>

  // Create timeout race
  const timeoutMarker = Symbol('timeout')

  const result = await Promise.race([
    new AsyncFunction(wrappedCode)(),
    new Promise<symbol>((resolve) =>
      setTimeout(() => resolve(timeoutMarker), timeout)
    ),
  ])

  if (result === timeoutMarker) {
    // Try to extract test names for better reporting
    const testNames = extractTestNames(code)
    if (testNames.length > 0) {
      return testNames.map(name => ({
        name,
        status: 'timeout' as const,
        message: 'Test execution timed out',
      }))
    }
    return [{
      name: 'Test execution',
      status: 'timeout' as const,
      message: 'Test execution timed out',
    }]
  }

  return result as TestCaseResult[]
}

/**
 * Wraps a bundle that already has harness to capture results externally.
 */
function wrapBundleWithExternalCapture(code: string, timeout: number): string {
  return `
    return (async function() {
      const __externalResults = [];
      const __pendingPromises = [];
      const __timeout = ${timeout};

      globalThis.__reportResult = function(name, status, message) {
        __externalResults.push({ name, status, message });
      };

      globalThis.__onTestComplete = function(result) {
        __externalResults.push(result);
      };

      try {
        const bundleResult = ${code}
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

      return __externalResults;
    })();
  `
}

/**
 * Wraps a bundle with the full test harness.
 */
function wrapBundleWithHarness(code: string, timeout: number): string {
  return `
    return (async function() {
      const __testResults = [];
      const __pendingPromises = [];
      const __timeout = ${timeout};

      function __reportResult(name, status, message) {
        __testResults.push({ name, status, message });
      }

      ${getTestHarnessShim(timeout)}

      try {
        ${code}
      } catch (e) {
        if (__testResults.length === 0) {
          throw e;
        }
      }

      if (__pendingPromises.length > 0) {
        await Promise.all(__pendingPromises);
      }

      return __testResults;
    })();
  `
}

/**
 * Extracts test names from bundle source code.
 */
function extractTestNames(code: string): string[] {
  const testNames: string[] = []
  const testNamePattern = /\b(?:test|async_test|promise_test)\s*\([\s\S]*?,\s*["']([^"']+)["']/g
  let match

  while ((match = testNamePattern.exec(code)) !== null) {
    const name = match[1]
    if (!testNames.includes(name)) {
      testNames.push(name)
    }
  }

  return testNames
}

/**
 * Returns the testharness.js shim implementation.
 */
function getTestHarnessShim(defaultTimeout: number): string {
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
      try {
        fn();
        __reportResult(name, 'pass');
      } catch (e) {
        __reportResult(name, 'fail', e.message);
      }
    }

    function async_test(fn, name, options) {
      const timeout = options?.timeout ?? __defaultTimeout;
      let resolveFn;
      let completed = false;

      const p = new Promise((resolve) => {
        resolveFn = resolve;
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
      const timeout = options?.timeout ?? __defaultTimeout;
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

    function setup(options) {}
    function done() {}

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
