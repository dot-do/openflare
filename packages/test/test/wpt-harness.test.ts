/**
 * WPT Test Harness Tests
 *
 * Tests for parsing Web Platform Test HTML files and extracting test scripts.
 * Following the Deno wpt.ts model.
 *
 * @see https://deno.com/manual@v1.12.2/contributing/web_platform_tests
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  WPTHarness,
  parseWPTHtml,
  resolveScriptSrc,
  type WPTTestFile,
  type WPTScript,
} from '../src/harness/index.js'

describe('WPTHarness', () => {
  describe('constructor', () => {
    it('should create harness with default options', () => {
      const harness = new WPTHarness()
      expect(harness).toBeInstanceOf(WPTHarness)
    })

    it('should accept wptRoot option', () => {
      const harness = new WPTHarness({ wptRoot: './custom/wpt' })
      expect(harness).toBeInstanceOf(WPTHarness)
    })
  })

  describe('parseTestFile', () => {
    let harness: WPTHarness

    beforeEach(() => {
      harness = new WPTHarness({ wptRoot: './test_utils/wpt' })
    })

    it('should parse a simple WPT HTML test file', async () => {
      const testFile = await harness.parseTestFile('fetch/api/basic.any.html')

      expect(testFile.path).toBe('fetch/api/basic.any.html')
      expect(testFile.title).toBeDefined()
      expect(testFile.scripts).toBeInstanceOf(Array)
      expect(testFile.scripts.length).toBeGreaterThan(0)
    })

    it('should extract inline scripts', async () => {
      const testFile = await harness.parseTestFile('streams/readable/basic.any.html')

      const inlineScripts = testFile.scripts.filter((s) => s.inline)
      expect(inlineScripts.length).toBeGreaterThan(0)
      expect(inlineScripts[0].content).toBeDefined()
    })

    it('should extract external script references', async () => {
      const testFile = await harness.parseTestFile('fetch/api/headers.any.html')

      const externalScripts = testFile.scripts.filter((s) => s.src)
      expect(externalScripts.length).toBeGreaterThan(0)
      expect(externalScripts[0].src).toMatch(/\.js$/)
    })

    it('should detect long timeout setting', async () => {
      const testFile = await harness.parseTestFile('encoding/textdecoder-streaming.any.html')

      expect(testFile.timeout).toBe('long')
    })

    it('should default to default timeout', async () => {
      const testFile = await harness.parseTestFile('url/url-constructor.any.html')

      expect(testFile.timeout).toBe('default')
    })

    it('should extract metadata from meta tags', async () => {
      const testFile = await harness.parseTestFile('fetch/api/cors.any.html')

      expect(testFile.metadata).toBeDefined()
      expect(typeof testFile.metadata).toBe('object')
    })

    it('should resolve relative script paths', async () => {
      const testFile = await harness.parseTestFile('crypto/subtle/digest.any.html', {
        baseUrl: 'https://wpt.live/',
      })

      const externalScript = testFile.scripts.find((s) => s.src)
      if (externalScript?.src) {
        expect(externalScript.src).toMatch(/^https:\/\/wpt\.live\//)
      }
    })

    it('should handle parameterized test files', async () => {
      const testFile = await harness.parseTestFile('encoding/streams/decode-utf8.any.html?1-10')

      expect(testFile.path).toBe('encoding/streams/decode-utf8.any.html?1-10')
    })

    it('should throw on non-existent test file', async () => {
      await expect(harness.parseTestFile('nonexistent/test.html')).rejects.toThrow()
    })
  })

  describe('extractTestCases', () => {
    let harness: WPTHarness

    beforeEach(() => {
      harness = new WPTHarness()
    })

    it('should extract test() calls from test file', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          {
            content: `
              test(function() {
                assert_equals(1 + 1, 2);
              }, "simple addition");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases.length).toBe(1)
      expect(testCases[0].name).toBe('simple addition')
      expect(testCases[0].async).toBe(false)
    })

    it('should extract async_test() calls', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          {
            content: `
              async_test(function(t) {
                setTimeout(t.done, 100);
              }, "async operation");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases.length).toBe(1)
      expect(testCases[0].name).toBe('async operation')
      expect(testCases[0].async).toBe(true)
    })

    it('should extract promise_test() calls', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          {
            content: `
              promise_test(async function() {
                const result = await fetch('/data');
                assert_equals(result.status, 200);
              }, "fetch promise");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases.length).toBe(1)
      expect(testCases[0].name).toBe('fetch promise')
      expect(testCases[0].async).toBe(true)
    })

    it('should extract multiple test cases from one file', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          {
            content: `
              test(() => assert_true(true), "test 1");
              test(() => assert_true(false), "test 2");
              promise_test(async () => {}, "test 3");
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases.length).toBe(3)
      expect(testCases.map((t) => t.name)).toEqual(['test 1', 'test 2', 'test 3'])
    })

    it('should extract test cases from multiple scripts', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          { content: 'test(() => {}, "script 1 test");', inline: true },
          { content: 'test(() => {}, "script 2 test");', inline: true },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases.length).toBe(2)
      expect(testCases.map((t) => t.name)).toEqual(['script 1 test', 'script 2 test'])
    })

    it('should handle test with timeout option', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          {
            content: `
              async_test(function(t) {
                // long operation
              }, "slow test", { timeout: 10000 });
            `,
            inline: true,
          },
        ],
        timeout: 'default',
        metadata: {},
      }

      const testCases = harness.extractTestCases(testFile)

      expect(testCases[0].timeout).toBe(10000)
    })
  })

  describe('generateBundle', () => {
    let harness: WPTHarness

    beforeEach(() => {
      harness = new WPTHarness()
    })

    it('should generate executable bundle from test file', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [{ content: 'test(() => {}, "test");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)

      expect(bundle).toContain('test')
      expect(typeof bundle).toBe('string')
    })

    it('should include testharness.js shim', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [{ content: 'test(() => {}, "test");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)

      // Should include WPT testharness shim functions
      expect(bundle).toContain('assert_equals')
      expect(bundle).toContain('assert_true')
      expect(bundle).toContain('assert_throws')
    })

    it('should wrap in IIFE for isolation', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [{ content: 'const x = 1;', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)

      expect(bundle).toMatch(/^\(function\s*\(\)\s*\{/)
      expect(bundle).toMatch(/\}\)\(\);?\s*$/)
    })

    it('should concatenate scripts in order', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [
          { content: '/* script 1 */', inline: true },
          { content: '/* script 2 */', inline: true },
          { content: '/* script 3 */', inline: true },
        ],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)

      const idx1 = bundle.indexOf('/* script 1 */')
      const idx2 = bundle.indexOf('/* script 2 */')
      const idx3 = bundle.indexOf('/* script 3 */')

      expect(idx1).toBeLessThan(idx2)
      expect(idx2).toBeLessThan(idx3)
    })

    it('should add reporter callback hooks', () => {
      const testFile: WPTTestFile = {
        path: 'test.any.html',
        title: 'Test',
        scripts: [{ content: 'test(() => {}, "test");', inline: true }],
        timeout: 'default',
        metadata: {},
      }

      const bundle = harness.generateBundle(testFile)

      // Should include hooks to report test results
      expect(bundle).toContain('__reportResult')
    })
  })

  describe('listTests', () => {
    let harness: WPTHarness

    beforeEach(() => {
      harness = new WPTHarness({ wptRoot: './test_utils/wpt' })
    })

    it('should list all test files', async () => {
      const tests = await harness.listTests()

      expect(tests).toBeInstanceOf(Array)
      expect(tests.length).toBeGreaterThan(0)
    })

    it('should filter by pattern', async () => {
      const tests = await harness.listTests('fetch/*')

      expect(tests.every((t) => t.startsWith('fetch/'))).toBe(true)
    })

    it('should return .any.html files', async () => {
      const tests = await harness.listTests()

      expect(tests.some((t) => t.endsWith('.any.html'))).toBe(true)
    })

    it('should return .window.html files', async () => {
      const tests = await harness.listTests()

      expect(tests.some((t) => t.endsWith('.window.html'))).toBe(true)
    })

    it('should return .worker.html files', async () => {
      const tests = await harness.listTests()

      expect(tests.some((t) => t.endsWith('.worker.html'))).toBe(true)
    })
  })
})

describe('parseWPTHtml', () => {
  it('should parse basic HTML structure', () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Test Title</title>
        </head>
        <body>
          <script>test(() => {}, "test");</script>
        </body>
      </html>
    `

    const result = parseWPTHtml(html)

    expect(result.title).toBe('Test Title')
    expect(result.scripts.length).toBe(1)
  })

  it('should extract external script src', () => {
    const html = `
      <!DOCTYPE html>
      <script src="/resources/testharness.js"></script>
      <script src="/resources/testharnessreport.js"></script>
      <script src="test.js"></script>
    `

    const result = parseWPTHtml(html)

    expect(result.scripts.length).toBe(3)
    expect(result.scripts[0].src).toBe('/resources/testharness.js')
    expect(result.scripts[0].inline).toBe(false)
    expect(result.scripts[2].src).toBe('test.js')
  })

  it('should extract inline script content', () => {
    const html = `
      <!DOCTYPE html>
      <script>
        const x = 1;
        test(() => {}, "inline test");
      </script>
    `

    const result = parseWPTHtml(html)

    expect(result.scripts.length).toBe(1)
    expect(result.scripts[0].inline).toBe(true)
    expect(result.scripts[0].content).toContain('const x = 1')
    expect(result.scripts[0].content).toContain('inline test')
  })

  it('should extract meta tags as metadata', () => {
    const html = `
      <!DOCTYPE html>
      <meta name="timeout" content="long">
      <meta name="variant" content="?default">
      <script>test(() => {}, "test");</script>
    `

    const result = parseWPTHtml(html)

    expect(result.metadata['timeout']).toBe('long')
    expect(result.metadata['variant']).toBe('?default')
  })

  it('should handle missing title', () => {
    const html = `<script>test(() => {}, "test");</script>`

    const result = parseWPTHtml(html)

    expect(result.title).toBe('')
  })

  it('should preserve script order', () => {
    const html = `
      <script src="a.js"></script>
      <script>inline 1</script>
      <script src="b.js"></script>
      <script>inline 2</script>
    `

    const result = parseWPTHtml(html)

    expect(result.scripts.length).toBe(4)
    expect(result.scripts[0].src).toBe('a.js')
    expect(result.scripts[1].content).toContain('inline 1')
    expect(result.scripts[2].src).toBe('b.js')
    expect(result.scripts[3].content).toContain('inline 2')
  })

  it('should handle script type="module"', () => {
    const html = `
      <script type="module">
        import { foo } from './foo.js';
        test(() => {}, "module test");
      </script>
    `

    const result = parseWPTHtml(html)

    expect(result.scripts[0].content).toContain('import')
  })

  it('should ignore non-JavaScript script types', () => {
    const html = `
      <script type="application/json">{"foo": "bar"}</script>
      <script>test(() => {}, "real test");</script>
    `

    const result = parseWPTHtml(html)

    // Should only include the JavaScript script
    expect(result.scripts.length).toBe(1)
    expect(result.scripts[0].content).toContain('real test')
  })
})

describe('resolveScriptSrc', () => {
  it('should resolve relative path to base URL', () => {
    const resolved = resolveScriptSrc('./test.js', 'https://wpt.live/fetch/')

    expect(resolved).toBe('https://wpt.live/fetch/test.js')
  })

  it('should resolve parent relative path', () => {
    const resolved = resolveScriptSrc('../common.js', 'https://wpt.live/fetch/api/')

    expect(resolved).toBe('https://wpt.live/fetch/common.js')
  })

  it('should handle absolute paths', () => {
    const resolved = resolveScriptSrc('/resources/testharness.js', 'https://wpt.live/fetch/')

    expect(resolved).toBe('https://wpt.live/resources/testharness.js')
  })

  it('should preserve full URLs', () => {
    const resolved = resolveScriptSrc('https://example.com/lib.js', 'https://wpt.live/fetch/')

    expect(resolved).toBe('https://example.com/lib.js')
  })

  it('should handle base URL without trailing slash', () => {
    const resolved = resolveScriptSrc('test.js', 'https://wpt.live/fetch')

    expect(resolved).toBe('https://wpt.live/test.js')
  })

  it('should handle base URL with path', () => {
    const resolved = resolveScriptSrc('test.js', 'https://wpt.live/fetch/api/basic.any.html')

    expect(resolved).toBe('https://wpt.live/fetch/api/test.js')
  })
})
