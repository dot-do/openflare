/**
 * Multi-Target Test Runner Tests
 *
 * Tests for running WPT tests against multiple Workers runtimes
 * and comparing results across targets.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  MultiTargetRunner,
  createTargetExecutor,
  type TestTarget,
  type TargetConfig,
  type TargetResult,
  type TargetComparison,
  type TargetExecutor,
  type TestFilter,
} from '../src/runners/index.js'
import type { WPTTestFile, WPTTestCase } from '../src/harness/index.js'
import type { TestFileResult, TestCaseResult } from '../src/expectations/index.js'

describe('MultiTargetRunner', () => {
  describe('constructor', () => {
    it('should create runner with single target', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })
      expect(runner).toBeInstanceOf(MultiTargetRunner)
    })

    it('should create runner with multiple targets', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare', 'miniflare', 'cloudflare'],
      })
      expect(runner).toBeInstanceOf(MultiTargetRunner)
    })

    it('should accept timeout option', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
        timeout: 60000,
      })
      expect(runner).toBeInstanceOf(MultiTargetRunner)
    })

    it('should accept concurrency option', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
        concurrency: 4,
      })
      expect(runner).toBeInstanceOf(MultiTargetRunner)
    })

    it('should accept reporter callback', () => {
      const reporter = vi.fn()
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
        reporter,
      })
      expect(runner).toBeInstanceOf(MultiTargetRunner)
    })
  })

  describe('configureTarget', () => {
    it('should configure target with base URL', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare', 'cloudflare'],
      })

      runner.configureTarget('cloudflare', {
        baseUrl: 'https://my-worker.example.workers.dev',
      })

      // Should not throw
      expect(true).toBe(true)
    })

    it('should configure target with environment variables', () => {
      const runner = new MultiTargetRunner({
        targets: ['miniflare'],
      })

      runner.configureTarget('miniflare', {
        env: {
          API_KEY: 'test-key',
          DEBUG: 'true',
        },
      })

      expect(true).toBe(true)
    })

    it('should configure target with custom options', () => {
      const runner = new MultiTargetRunner({
        targets: ['workerd'],
      })

      runner.configureTarget('workerd', {
        options: {
          compatibility_date: '2024-01-01',
          compatibility_flags: ['nodejs_compat'],
        },
      })

      expect(true).toBe(true)
    })

    it('should throw for unconfigured target', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      expect(() => {
        runner.configureTarget('cloudflare' as TestTarget, {})
      }).toThrow()
    })
  })

  describe('runTests', () => {
    let runner: MultiTargetRunner
    let testFiles: WPTTestFile[]

    beforeEach(() => {
      runner = new MultiTargetRunner({
        targets: ['openflare', 'miniflare'],
        timeout: 10000,
        concurrency: 2,
      })

      testFiles = [
        {
          path: 'fetch/basic.any.html',
          title: 'Fetch Basic Tests',
          scripts: [{ content: 'test(() => {}, "basic");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
        {
          path: 'streams/readable.any.html',
          title: 'Streams Readable Tests',
          scripts: [{ content: 'test(() => {}, "readable");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]
    })

    it('should run tests against all targets', async () => {
      const results = await runner.runTests(testFiles)

      expect(results.size).toBe(2)
      expect(results.has('openflare')).toBe(true)
      expect(results.has('miniflare')).toBe(true)
    })

    it('should return results for each target', async () => {
      const results = await runner.runTests(testFiles)

      const openflareResults = results.get('openflare')
      expect(openflareResults).toBeDefined()
      expect(openflareResults!.target).toBe('openflare')
      expect(openflareResults!.results).toHaveLength(2)
    })

    it('should include duration for each target', async () => {
      const results = await runner.runTests(testFiles)

      const openflareResults = results.get('openflare')
      expect(openflareResults!.duration).toBeGreaterThanOrEqual(0)
    })

    it('should filter tests by include pattern', async () => {
      const filter: TestFilter = {
        include: ['fetch/*'],
      }

      const results = await runner.runTests(testFiles, filter)

      const openflareResults = results.get('openflare')
      expect(openflareResults!.results).toHaveLength(1)
      expect(openflareResults!.results[0].path).toBe('fetch/basic.any.html')
    })

    it('should filter tests by exclude pattern', async () => {
      const filter: TestFilter = {
        exclude: ['fetch/*'],
      }

      const results = await runner.runTests(testFiles, filter)

      const openflareResults = results.get('openflare')
      expect(openflareResults!.results).toHaveLength(1)
      expect(openflareResults!.results[0].path).toBe('streams/readable.any.html')
    })

    it('should call reporter callback for each test case', async () => {
      const reporter = vi.fn()
      const runnerWithReporter = new MultiTargetRunner({
        targets: ['openflare'],
        reporter,
      })

      await runnerWithReporter.runTests(testFiles)

      expect(reporter).toHaveBeenCalled()
      const [result, target, testFile] = reporter.mock.calls[0]
      expect(result).toHaveProperty('name')
      expect(result).toHaveProperty('status')
      expect(target).toBe('openflare')
      expect(testFile).toMatch(/\.html$/)
    })

    it('should handle target errors gracefully', async () => {
      runner.configureTarget('openflare', {
        baseUrl: 'http://nonexistent:9999',
      })

      const results = await runner.runTests(testFiles)

      const openflareResults = results.get('openflare')
      expect(openflareResults!.error).toBeDefined()
    })

    it('should respect timeout setting', async () => {
      const slowRunner = new MultiTargetRunner({
        targets: ['openflare'],
        timeout: 1, // 1ms timeout
      })

      const slowTests: WPTTestFile[] = [
        {
          path: 'slow/test.html',
          title: 'Slow Test',
          scripts: [
            {
              content: `
              promise_test(async () => {
                await new Promise(r => setTimeout(r, 10000));
              }, "slow test");
            `,
              inline: true,
            },
          ],
          timeout: 'long',
          metadata: {},
        },
      ]

      const results = await slowRunner.runTests(slowTests)
      const result = results.get('openflare')
      expect(result!.results[0].cases[0].status).toBe('timeout')
    })
  })

  describe('runTestFile', () => {
    let runner: MultiTargetRunner

    beforeEach(() => {
      runner = new MultiTargetRunner({
        targets: ['openflare'],
      })
    })

    it('should run single test file against target', async () => {
      const testFile: WPTTestFile = {
        path: 'url/url-constructor.any.html',
        title: 'URL Constructor',
        scripts: [{ content: 'test(() => {}, "url");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const result = await runner.runTestFile(testFile, 'openflare')

      expect(result.path).toBe('url/url-constructor.any.html')
      expect(result.status).toMatch(/^(pass|fail|error)$/)
      expect(result.cases).toBeInstanceOf(Array)
    })

    it('should return pass status when all tests pass', async () => {
      const testFile: WPTTestFile = {
        path: 'test.html',
        title: 'Test',
        scripts: [{ content: 'test(() => assert_true(true), "passes");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const result = await runner.runTestFile(testFile, 'openflare')

      expect(result.status).toBe('pass')
    })

    it('should return fail status when any test fails', async () => {
      const testFile: WPTTestFile = {
        path: 'test.html',
        title: 'Test',
        scripts: [{ content: 'test(() => assert_true(false), "fails");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const result = await runner.runTestFile(testFile, 'openflare')

      expect(result.status).toBe('fail')
    })

    it('should return error status on harness error', async () => {
      const testFile: WPTTestFile = {
        path: 'test.html',
        title: 'Test',
        scripts: [{ content: 'throw new Error("harness error")', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const result = await runner.runTestFile(testFile, 'openflare')

      expect(result.status).toBe('error')
      expect(result.harnessError).toBeDefined()
    })

    it('should include duration in result', async () => {
      const testFile: WPTTestFile = {
        path: 'test.html',
        title: 'Test',
        scripts: [{ content: 'test(() => {}, "quick");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const result = await runner.runTestFile(testFile, 'openflare')

      expect(result.duration).toBeGreaterThanOrEqual(0)
    })
  })

  describe('runTestCase', () => {
    let runner: MultiTargetRunner

    beforeEach(() => {
      runner = new MultiTargetRunner({
        targets: ['openflare'],
      })
    })

    it('should run single test case against target', async () => {
      const testCase: WPTTestCase = {
        name: 'simple assertion',
        fn: 'assert_equals(1 + 1, 2)',
        async: false,
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.name).toBe('simple assertion')
      expect(result.status).toMatch(/^(pass|fail|skip|timeout)$/)
    })

    it('should return pass for passing test', async () => {
      const testCase: WPTTestCase = {
        name: 'passing test',
        fn: 'assert_true(true)',
        async: false,
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.status).toBe('pass')
    })

    it('should return fail for failing test', async () => {
      const testCase: WPTTestCase = {
        name: 'failing test',
        fn: 'assert_true(false)',
        async: false,
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.status).toBe('fail')
      expect(result.message).toBeDefined()
    })

    it('should handle async test cases', async () => {
      const testCase: WPTTestCase = {
        name: 'async test',
        fn: 'await Promise.resolve(); assert_true(true)',
        async: true,
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.status).toBe('pass')
    })

    it('should respect test case timeout', async () => {
      const testCase: WPTTestCase = {
        name: 'slow test',
        fn: 'await new Promise(r => setTimeout(r, 60000))',
        async: true,
        timeout: 10, // 10ms timeout
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.status).toBe('timeout')
    })

    it('should include duration in result', async () => {
      const testCase: WPTTestCase = {
        name: 'timed test',
        fn: 'assert_true(true)',
        async: false,
      }

      const result = await runner.runTestCase(testCase, 'openflare')

      expect(result.duration).toBeGreaterThanOrEqual(0)
    })
  })

  describe('compare', () => {
    let runner: MultiTargetRunner

    beforeEach(async () => {
      runner = new MultiTargetRunner({
        targets: ['openflare', 'miniflare', 'cloudflare'],
      })

      // Run some tests first to have results to compare
      const testFiles: WPTTestFile[] = [
        {
          path: 'test1.html',
          title: 'Test 1',
          scripts: [{ content: 'test(() => {}, "test 1");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
        {
          path: 'test2.html',
          title: 'Test 2',
          scripts: [{ content: 'test(() => assert_true(false), "test 2");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)
    })

    it('should compare results between two targets', () => {
      const comparison = runner.compare('openflare', 'cloudflare')

      expect(comparison.target1).toBe('openflare')
      expect(comparison.target2).toBe('cloudflare')
    })

    it('should identify tests that pass in both', () => {
      const comparison = runner.compare('openflare', 'miniflare')

      expect(comparison.bothPass).toBeInstanceOf(Array)
    })

    it('should identify tests that fail in both', () => {
      const comparison = runner.compare('openflare', 'miniflare')

      expect(comparison.bothFail).toBeInstanceOf(Array)
    })

    it('should identify tests that only pass in target1', () => {
      const comparison = runner.compare('openflare', 'cloudflare')

      expect(comparison.onlyTarget1Passes).toBeInstanceOf(Array)
    })

    it('should identify tests that only pass in target2', () => {
      const comparison = runner.compare('openflare', 'cloudflare')

      expect(comparison.onlyTarget2Passes).toBeInstanceOf(Array)
    })

    it('should throw if target1 has no results', () => {
      const freshRunner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      expect(() => {
        freshRunner.compare('openflare', 'miniflare')
      }).toThrow()
    })

    it('should throw if target2 has no results', () => {
      expect(() => {
        runner.compare('openflare', 'workerd')
      }).toThrow()
    })
  })

  describe('getResults', () => {
    it('should return results for a target', async () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      const testFiles: WPTTestFile[] = [
        {
          path: 'test.html',
          title: 'Test',
          scripts: [{ content: 'test(() => {}, "test");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)

      const results = runner.getResults('openflare')
      expect(results).toBeDefined()
      expect(results!.target).toBe('openflare')
    })

    it('should return undefined for target without results', () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      const results = runner.getResults('openflare')
      expect(results).toBeUndefined()
    })
  })

  describe('generateReport', () => {
    it('should generate summary report', async () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare', 'miniflare'],
      })

      const testFiles: WPTTestFile[] = [
        {
          path: 'test.html',
          title: 'Test',
          scripts: [{ content: 'test(() => {}, "test");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)

      const report = runner.generateReport()

      expect(typeof report).toBe('string')
      expect(report).toContain('openflare')
      expect(report).toContain('miniflare')
    })

    it('should include pass/fail counts', async () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      const testFiles: WPTTestFile[] = [
        {
          path: 'pass.html',
          title: 'Pass',
          scripts: [{ content: 'test(() => assert_true(true), "pass");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
        {
          path: 'fail.html',
          title: 'Fail',
          scripts: [{ content: 'test(() => assert_true(false), "fail");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)

      const report = runner.generateReport()

      expect(report).toMatch(/pass/i)
      expect(report).toMatch(/fail/i)
    })

    it('should include timing information', async () => {
      const runner = new MultiTargetRunner({
        targets: ['openflare'],
      })

      const testFiles: WPTTestFile[] = [
        {
          path: 'test.html',
          title: 'Test',
          scripts: [{ content: 'test(() => {}, "test");', inline: true }],
          timeout: 'default',
          metadata: {},
        },
      ]

      await runner.runTests(testFiles)

      const report = runner.generateReport()

      expect(report).toMatch(/\d+(\.\d+)?/i) // Should contain timing numbers
    })
  })
})

describe('createTargetExecutor', () => {
  it('should create executor for openflare', () => {
    const executor = createTargetExecutor('openflare')

    expect(executor.target).toBe('openflare')
    expect(typeof executor.execute).toBe('function')
    expect(typeof executor.dispose).toBe('function')
  })

  it('should create executor for miniflare', () => {
    const executor = createTargetExecutor('miniflare')

    expect(executor.target).toBe('miniflare')
  })

  it('should create executor for cloudflare', () => {
    const executor = createTargetExecutor('cloudflare')

    expect(executor.target).toBe('cloudflare')
  })

  it('should create executor for workerd', () => {
    const executor = createTargetExecutor('workerd')

    expect(executor.target).toBe('workerd')
  })

  it('should accept target configuration', () => {
    const config: TargetConfig = {
      name: 'openflare',
      baseUrl: 'http://localhost:8787',
      env: { DEBUG: 'true' },
    }

    const executor = createTargetExecutor('openflare', config)

    expect(executor.target).toBe('openflare')
  })

  describe('executor.execute', () => {
    it('should execute bundle and return results', async () => {
      const executor = createTargetExecutor('openflare')

      const bundle = `
        test(() => assert_true(true), "passing test");
        test(() => assert_true(false), "failing test");
      `

      const results = await executor.execute(bundle)

      expect(results).toHaveLength(2)
      expect(results[0].name).toBe('passing test')
      expect(results[1].name).toBe('failing test')
    })

    it('should return pass status for passing tests', async () => {
      const executor = createTargetExecutor('openflare')

      const bundle = 'test(() => assert_equals(1, 1), "equals");'

      const results = await executor.execute(bundle)

      expect(results[0].status).toBe('pass')
    })

    it('should return fail status for failing tests', async () => {
      const executor = createTargetExecutor('openflare')

      const bundle = 'test(() => assert_equals(1, 2), "not equals");'

      const results = await executor.execute(bundle)

      expect(results[0].status).toBe('fail')
      expect(results[0].message).toContain('assert')
    })

    it('should handle async tests', async () => {
      const executor = createTargetExecutor('openflare')

      const bundle = `
        promise_test(async () => {
          const result = await Promise.resolve(42);
          assert_equals(result, 42);
        }, "async test");
      `

      const results = await executor.execute(bundle)

      expect(results[0].name).toBe('async test')
      expect(results[0].status).toBe('pass')
    })

    it('should handle syntax errors', async () => {
      const executor = createTargetExecutor('openflare')

      const bundle = 'this is not valid javascript {'

      await expect(executor.execute(bundle)).rejects.toThrow()
    })
  })

  describe('executor.dispose', () => {
    it('should cleanup resources', async () => {
      const executor = createTargetExecutor('openflare')

      await executor.dispose()

      // Should not throw after dispose
      expect(true).toBe(true)
    })

    it('should be idempotent', async () => {
      const executor = createTargetExecutor('openflare')

      await executor.dispose()
      await executor.dispose() // Should not throw

      expect(true).toBe(true)
    })
  })
})

describe('TestFilter', () => {
  let runner: MultiTargetRunner
  let testFiles: WPTTestFile[]

  beforeEach(() => {
    runner = new MultiTargetRunner({
      targets: ['openflare'],
    })

    testFiles = [
      {
        path: 'fetch/api/basic.any.html',
        title: 'Fetch Basic',
        scripts: [{ content: 'test(() => {}, "basic");', inline: true }],
        timeout: 'default',
        metadata: {},
      },
      {
        path: 'fetch/api/headers.any.html',
        title: 'Fetch Headers',
        scripts: [{ content: 'test(() => {}, "headers");', inline: true }],
        timeout: 'default',
        metadata: {},
      },
      {
        path: 'streams/readable.any.html',
        title: 'Streams Readable',
        scripts: [{ content: 'test(() => {}, "readable");', inline: true }],
        timeout: 'default',
        metadata: {},
      },
      {
        path: 'url/url.any.html',
        title: 'URL',
        scripts: [{ content: 'test(() => {}, "url");', inline: true }],
        timeout: 'default',
        metadata: {},
      },
    ]
  })

  it('should support multiple include patterns', async () => {
    const filter: TestFilter = {
      include: ['fetch/*', 'url/*'],
    }

    const results = await runner.runTests(testFiles, filter)
    const openflareResults = results.get('openflare')

    expect(openflareResults!.results).toHaveLength(3) // 2 fetch + 1 url
  })

  it('should support multiple exclude patterns', async () => {
    const filter: TestFilter = {
      exclude: ['fetch/*', 'streams/*'],
    }

    const results = await runner.runTests(testFiles, filter)
    const openflareResults = results.get('openflare')

    expect(openflareResults!.results).toHaveLength(1) // only url
    expect(openflareResults!.results[0].path).toBe('url/url.any.html')
  })

  it('should combine include and exclude', async () => {
    const filter: TestFilter = {
      include: ['fetch/*'],
      exclude: ['*/headers*'],
    }

    const results = await runner.runTests(testFiles, filter)
    const openflareResults = results.get('openflare')

    expect(openflareResults!.results).toHaveLength(1)
    expect(openflareResults!.results[0].path).toBe('fetch/api/basic.any.html')
  })

  it('should filter by only failing tests', async () => {
    // This would require expectations to be set up
    const filter: TestFilter = {
      onlyFailing: true,
    }

    const results = await runner.runTests(testFiles, filter)

    // Without expectations, no tests are "expected to fail"
    expect(results.get('openflare')!.results.length).toBeLessThanOrEqual(testFiles.length)
  })

  it('should filter by only passing tests', async () => {
    const filter: TestFilter = {
      onlyPassing: true,
    }

    const results = await runner.runTests(testFiles, filter)

    expect(results.get('openflare')!.results.length).toBeLessThanOrEqual(testFiles.length)
  })
})
