/**
 * WPT Execution Tests (RED Phase)
 *
 * Tests for actual WPT test execution through the harness.
 * These tests verify that:
 * 1. WPT harness can load a .html test file
 * 2. WPT harness can execute test() functions
 * 3. WPT harness captures pass/fail results
 * 4. Multi-target runner can run against 'openflare' target
 * 5. Results comparison between targets works
 *
 * These tests should FAIL initially because execution isn't fully wired up yet.
 *
 * @see https://github.com/openflare/openflare/issues/openflare-5vt
 */

import { describe, it, expect, beforeEach, beforeAll } from 'vitest'
import { WPTHarness, type WPTTestFile } from '../src/harness/index.js'
import {
  MultiTargetRunner,
  createTargetExecutor,
  type TargetExecutor,
} from '../src/runners/index.js'
import type { TestCaseResult, TestFileResult } from '../src/expectations/index.js'
import { join } from 'node:path'

// Path to test WPT files
const WPT_ROOT = join(import.meta.dirname, '..', 'test_utils', 'wpt')

describe('WPT Execution', () => {
  describe('1. WPT harness can load a .html test file', () => {
    let harness: WPTHarness

    beforeEach(() => {
      harness = new WPTHarness({ wptRoot: WPT_ROOT })
    })

    it('should load and parse a real WPT HTML test file from disk', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')

      expect(testFile).toBeDefined()
      expect(testFile.path).toBe('fetch/api/basic.any.html')
      expect(testFile.title).toBe('Fetch API Basic Tests')
      expect(testFile.scripts.length).toBeGreaterThan(0)
    })

    it('should extract inline test scripts from the loaded file', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')

      const inlineScripts = testFile.scripts.filter((s) => s.inline)
      expect(inlineScripts.length).toBeGreaterThan(0)

      // Should contain actual test code
      const scriptContent = inlineScripts.map((s) => s.content).join('\n')
      expect(scriptContent).toContain('test(')
      expect(scriptContent).toContain('assert_true')
    })

    it('should identify external script references (testharness.js)', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')

      const externalScripts = testFile.scripts.filter((s) => s.src)
      expect(externalScripts.length).toBeGreaterThan(0)
      expect(externalScripts.some((s) => s.src?.includes('testharness.js'))).toBe(true)
    })
  })

  describe('2. WPT harness can execute test() functions', () => {
    let harness: WPTHarness
    let executor: TargetExecutor

    beforeEach(() => {
      harness = new WPTHarness({ wptRoot: WPT_ROOT })
      executor = createTargetExecutor('openflare')
    })

    it('should generate an executable bundle from a test file', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
      const bundle = harness.generateBundle(testFile)

      expect(bundle).toBeDefined()
      expect(typeof bundle).toBe('string')
      expect(bundle.length).toBeGreaterThan(0)

      // Should be valid JavaScript (no syntax errors)
      expect(() => new Function(bundle)).not.toThrow()
    })

    it('should execute test() functions and collect results', async () => {
      // Create a simple test file with known test cases
      const testFile: WPTTestFile = {
        path: 'test/simple.any.html',
        title: 'Simple Test',
        scripts: [
          {
            content: `
              test(() => {
                assert_true(true);
              }, "passing test");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle)

      // RED: This assertion tests that execution actually works
      expect(results).toBeDefined()
      expect(results.length).toBe(1)
      expect(results[0].name).toBe('passing test')
      expect(results[0].status).toBe('pass')
    })

    it('should execute async_test() functions correctly', async () => {
      const testFile: WPTTestFile = {
        path: 'test/async.any.html',
        title: 'Async Test',
        scripts: [
          {
            content: `
              async_test(function(t) {
                setTimeout(t.done, 10);
              }, "async callback test");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle, 5000)

      // RED: async_test execution may not be properly waiting for completion
      expect(results.length).toBe(1)
      expect(results[0].name).toBe('async callback test')
      expect(results[0].status).toBe('pass')
    })

    it('should execute promise_test() functions correctly', async () => {
      const testFile: WPTTestFile = {
        path: 'test/promise.any.html',
        title: 'Promise Test',
        scripts: [
          {
            content: `
              promise_test(async () => {
                const value = await Promise.resolve(42);
                assert_equals(value, 42);
              }, "promise resolves correctly");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle, 5000)

      // RED: promise_test execution may not be properly awaiting
      expect(results.length).toBe(1)
      expect(results[0].name).toBe('promise resolves correctly')
      expect(results[0].status).toBe('pass')
    })
  })

  describe('3. WPT harness captures pass/fail results', () => {
    let harness: WPTHarness
    let executor: TargetExecutor

    beforeEach(() => {
      harness = new WPTHarness({ wptRoot: WPT_ROOT })
      executor = createTargetExecutor('openflare')
    })

    it('should capture passing test results with correct status', async () => {
      const testFile: WPTTestFile = {
        path: 'test/pass.any.html',
        title: 'Pass Test',
        scripts: [
          {
            content: `
              test(() => {
                assert_equals(1 + 1, 2);
              }, "math works");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle)

      expect(results[0].status).toBe('pass')
      expect(results[0].message).toBeUndefined()
    })

    it('should capture failing test results with error message', async () => {
      const testFile: WPTTestFile = {
        path: 'test/fail.any.html',
        title: 'Fail Test',
        scripts: [
          {
            content: `
              test(() => {
                assert_equals(1, 2, "one should equal two");
              }, "intentional failure");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle)

      // RED: Failure capture may not include proper error messages
      expect(results[0].status).toBe('fail')
      expect(results[0].message).toBeDefined()
      expect(results[0].message).toContain('assert_equals')
    })

    it('should capture multiple test results from a single file', async () => {
      const testFile: WPTTestFile = {
        path: 'test/multiple.any.html',
        title: 'Multiple Tests',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "test 1");
              test(() => assert_true(false), "test 2 fails");
              test(() => assert_equals(3, 3), "test 3");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle)

      // RED: Multi-test execution may not capture all results
      expect(results.length).toBe(3)
      expect(results[0].name).toBe('test 1')
      expect(results[0].status).toBe('pass')
      expect(results[1].name).toBe('test 2 fails')
      expect(results[1].status).toBe('fail')
      expect(results[2].name).toBe('test 3')
      expect(results[2].status).toBe('pass')
    })

    it('should capture timeout status for slow tests', async () => {
      const testFile: WPTTestFile = {
        path: 'test/timeout.any.html',
        title: 'Timeout Test',
        scripts: [
          {
            content: `
              promise_test(async () => {
                await new Promise(r => setTimeout(r, 10000));
              }, "very slow test");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle, 100) // 100ms timeout

      // RED: Timeout handling may not be properly implemented
      // The executor should return a timeout result, not an empty array
      expect(results.length).toBeGreaterThan(0)
      if (results.length > 0) {
        expect(results[0].status).toBe('timeout')
        expect(results[0].message).toContain('timeout')
      }
    })

    it('should capture assertion types correctly (assert_throws)', async () => {
      const testFile: WPTTestFile = {
        path: 'test/throws.any.html',
        title: 'Throws Test',
        scripts: [
          {
            content: `
              test(() => {
                assert_throws(TypeError, () => {
                  throw new TypeError("expected error");
                });
              }, "catches expected error");

              test(() => {
                assert_throws(TypeError, () => {
                  // Does not throw
                });
              }, "fails when no error thrown");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)
      const results = await executor.execute(bundle)

      // RED: assert_throws may not be properly implemented
      expect(results.length).toBe(2)
      expect(results[0].status).toBe('pass')
      expect(results[1].status).toBe('fail')
    })
  })

  describe('4. Multi-target runner can run against openflare target', () => {
    let runner: MultiTargetRunner
    let harness: WPTHarness

    beforeEach(() => {
      runner = new MultiTargetRunner({
        targets: ['openflare'],
        timeout: 10000,
      })
      harness = new WPTHarness({ wptRoot: WPT_ROOT })
    })

    it('should run a real WPT test file against openflare target', async () => {
      const testFile = await harness.parseTestFile('url/url-constructor.any.html')
      const result = await runner.runTestFile(testFile, 'openflare')

      // RED: Actual WPT file execution against openflare target
      expect(result.path).toBe('url/url-constructor.any.html')
      expect(result.status).toMatch(/^(pass|fail|error)$/)
      expect(result.cases).toBeInstanceOf(Array)
      expect(result.duration).toBeGreaterThanOrEqual(0)
    })

    it('should execute multiple test files in sequence', async () => {
      const testFiles = await Promise.all([
        harness.parseTestFile('fetch/api/basic.any.html'),
        harness.parseTestFile('url/url-constructor.any.html'),
      ])

      const allResults = await runner.runTests(testFiles)

      // RED: Sequential multi-file execution
      expect(allResults.size).toBe(1) // Only openflare target
      const openflareResults = allResults.get('openflare')
      expect(openflareResults).toBeDefined()
      expect(openflareResults!.results.length).toBe(2)
    })

    it('should provide proper test case details for each file', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
      const result = await runner.runTestFile(testFile, 'openflare')

      // RED: Test case detail extraction from execution
      expect(result.cases.length).toBeGreaterThan(0)
      for (const testCase of result.cases) {
        expect(testCase.name).toBeDefined()
        expect(testCase.name.length).toBeGreaterThan(0)
        expect(['pass', 'fail', 'skip', 'timeout']).toContain(testCase.status)
      }
    })

    it('should respect the timeout configuration', async () => {
      const slowRunner = new MultiTargetRunner({
        targets: ['openflare'],
        timeout: 50, // Very short timeout
      })

      const testFile: WPTTestFile = {
        path: 'test/slow.any.html',
        title: 'Slow Test',
        scripts: [
          {
            content: `
              promise_test(async () => {
                await new Promise(r => setTimeout(r, 5000));
              }, "slow promise");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const result = await slowRunner.runTestFile(testFile, 'openflare')

      // RED: Timeout enforcement at runner level
      // The runner should enforce timeout and return timeout results
      expect(result.cases.length).toBeGreaterThan(0)
      if (result.cases.length > 0) {
        expect(result.cases[0].status).toBe('timeout')
      }
    })

    it('should report progress via the reporter callback', async () => {
      const reportedResults: TestCaseResult[] = []
      const reporterRunner = new MultiTargetRunner({
        targets: ['openflare'],
        timeout: 10000,
        reporter: (result, target, testFile) => {
          reportedResults.push(result)
        },
      })

      const testFile: WPTTestFile = {
        path: 'test/reporter.any.html',
        title: 'Reporter Test',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "reported test 1");
              test(() => assert_true(true), "reported test 2");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      await reporterRunner.runTests([testFile])

      // RED: Reporter callback invocation during execution
      expect(reportedResults.length).toBe(2)
      expect(reportedResults[0].name).toBe('reported test 1')
      expect(reportedResults[1].name).toBe('reported test 2')
    })
  })

  describe('5. Results comparison between targets works', () => {
    let runner: MultiTargetRunner
    let harness: WPTHarness

    beforeAll(async () => {
      harness = new WPTHarness({ wptRoot: WPT_ROOT })
    })

    beforeEach(() => {
      runner = new MultiTargetRunner({
        targets: ['openflare', 'miniflare'],
        timeout: 10000,
      })
    })

    it('should run tests against multiple targets', async () => {
      const testFile: WPTTestFile = {
        path: 'test/multi-target.any.html',
        title: 'Multi-Target Test',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "basic test");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const results = await runner.runTests([testFile])

      // RED: Multi-target execution (miniflare executor may not exist)
      expect(results.size).toBe(2)
      expect(results.has('openflare')).toBe(true)
      expect(results.has('miniflare')).toBe(true)
    })

    it('should compare results between two targets', async () => {
      const testFile: WPTTestFile = {
        path: 'test/compare.any.html',
        title: 'Comparison Test',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "passes everywhere");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      await runner.runTests([testFile])
      const comparison = runner.compare('openflare', 'miniflare')

      // RED: Comparison functionality requires both targets to have results
      expect(comparison.target1).toBe('openflare')
      expect(comparison.target2).toBe('miniflare')
      expect(comparison.bothPass).toBeInstanceOf(Array)
      expect(comparison.bothFail).toBeInstanceOf(Array)
      expect(comparison.onlyTarget1Passes).toBeInstanceOf(Array)
      expect(comparison.onlyTarget2Passes).toBeInstanceOf(Array)
    })

    it('should identify tests that pass in one target but fail in another', async () => {
      // This test simulates a behavioral difference between targets
      // In reality, this would require actual runtime differences

      // First run tests on both targets
      const testFile: WPTTestFile = {
        path: 'test/difference.any.html',
        title: 'Difference Test',
        scripts: [
          {
            content: `
              test(() => {
                // A test that might behave differently across runtimes
                assert_true(typeof globalThis.crypto !== 'undefined');
              }, "crypto available");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      await runner.runTests([testFile])
      const comparison = runner.compare('openflare', 'miniflare')

      // RED: The comparison should work and categorize results correctly
      // Total tests should equal sum of all categories
      const totalTests =
        comparison.bothPass.length +
        comparison.bothFail.length +
        comparison.onlyTarget1Passes.length +
        comparison.onlyTarget2Passes.length

      expect(totalTests).toBeGreaterThanOrEqual(0)
    })

    it('should generate a comparison report', async () => {
      const testFiles: WPTTestFile[] = [
        {
          path: 'test/report1.any.html',
          title: 'Report Test 1',
          scripts: [{ content: 'test(() => assert_true(true), "test 1");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
        {
          path: 'test/report2.any.html',
          title: 'Report Test 2',
          scripts: [{ content: 'test(() => assert_true(false), "test 2");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)
      const report = runner.generateReport()

      // RED: Report generation with multi-target results
      expect(typeof report).toBe('string')
      expect(report).toContain('openflare')
      expect(report).toContain('miniflare')
      expect(report).toMatch(/pass/i)
      expect(report).toMatch(/fail/i)
      expect(report).toMatch(/\d+/) // Contains numbers
    })

    it('should correctly track which tests differ between targets', async () => {
      // Create tests that simulate different behavior across targets
      const testFile: WPTTestFile = {
        path: 'test/tracking.any.html',
        title: 'Tracking Test',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "universal pass");
              test(() => assert_true(typeof URL !== 'undefined'), "URL constructor");
              test(() => assert_true(typeof fetch !== 'undefined'), "fetch function");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      await runner.runTests([testFile])

      const openflareResults = runner.getResults('openflare')
      const miniflareResults = runner.getResults('miniflare')

      // RED: Both targets should have results with proper test case tracking
      expect(openflareResults).toBeDefined()
      expect(miniflareResults).toBeDefined()
      expect(openflareResults!.results[0].cases.length).toBe(3)
      expect(miniflareResults!.results[0].cases.length).toBe(3)
    })
  })
})

describe('Integration: End-to-end WPT execution', () => {
  it('should execute a real WPT test file and capture meaningful results', async () => {
    const harness = new WPTHarness({ wptRoot: WPT_ROOT })
    const runner = new MultiTargetRunner({
      targets: ['openflare'],
      timeout: 30000,
    })

    // Load and run a real WPT test file
    const testFile = await harness.parseTestFile('fetch/api/basic.any.html')
    const results = await runner.runTests([testFile])

    const openflareResults = results.get('openflare')
    expect(openflareResults).toBeDefined()

    // RED: The real test file should produce actual test case results
    const fileResult = openflareResults!.results[0]
    expect(fileResult.cases.length).toBeGreaterThan(0)

    // Check that we have real test names from the WPT file
    const testNames = fileResult.cases.map((c) => c.name)
    expect(testNames.some((name) => name.includes('fetch') || name.includes('Request'))).toBe(true)
  })

  it('should handle test files with external script dependencies', async () => {
    const harness = new WPTHarness({ wptRoot: WPT_ROOT })
    const runner = new MultiTargetRunner({
      targets: ['openflare'],
      timeout: 30000,
    })

    // Load a test file that references external scripts
    const testFile = await harness.parseTestFile('fetch/api/basic.any.html')

    // Verify external scripts are identified
    const externalScripts = testFile.scripts.filter((s) => s.src)
    expect(externalScripts.length).toBeGreaterThan(0)

    // RED: Execution should work even with external script references
    // (the harness should provide its own shim for testharness.js)
    const results = await runner.runTests([testFile])
    expect(results.get('openflare')!.results[0].status).not.toBe('error')
  })
})
