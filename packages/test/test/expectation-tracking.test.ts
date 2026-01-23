/**
 * Expectation JSON Tracking System Tests
 *
 * Tests for loading, updating, and diffing test expectations.
 * Following Deno's expectation.json format.
 *
 * @see https://deno.land/x/deno@v1.11.1/tools/wpt/expectation.json
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  ExpectationManager,
  resultsToExpectation,
  parseExpectationJson,
  type ExpectationTree,
  type ExpectationValue,
  type TestFileResult,
  type TestCaseResult,
} from '../src/expectations/index.js'

describe('ExpectationManager', () => {
  let tempDir: string
  let expectationPath: string

  beforeEach(async () => {
    tempDir = join(tmpdir(), `openflare-test-${Date.now()}`)
    await fs.mkdir(tempDir, { recursive: true })
    expectationPath = join(tempDir, 'expectations.json')
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  describe('constructor', () => {
    it('should create manager with string path', () => {
      const manager = new ExpectationManager(expectationPath)
      expect(manager).toBeInstanceOf(ExpectationManager)
    })

    it('should create manager with options object', () => {
      const manager = new ExpectationManager({
        path: expectationPath,
        autoSave: true,
      })
      expect(manager).toBeInstanceOf(ExpectationManager)
    })
  })

  describe('load', () => {
    it('should load expectations from file', async () => {
      const expectations: ExpectationTree = {
        fetch: {
          'basic.any.html': true,
          'headers.any.html': ['Header test 1', 'Header test 2'],
        },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations, null, 2))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('fetch/basic.any.html')).toBe(true)
      expect(manager.get('fetch/headers.any.html')).toEqual(['Header test 1', 'Header test 2'])
    })

    it('should handle empty file', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.toJSON()).toEqual({})
    })

    it('should throw on malformed JSON', async () => {
      await fs.writeFile(expectationPath, 'not valid json')

      const manager = new ExpectationManager(expectationPath)
      await expect(manager.load()).rejects.toThrow()
    })

    it('should handle non-existent file', async () => {
      const manager = new ExpectationManager(join(tempDir, 'nonexistent.json'))
      await expect(manager.load()).rejects.toThrow()
    })

    it('should load deeply nested expectations', async () => {
      const expectations: ExpectationTree = {
        crypto: {
          subtle: {
            digest: {
              'sha256.any.html': true,
              'sha512.any.html': false,
            },
            encrypt: {
              'aes-gcm.any.html': ['Encryption test fails'],
            },
          },
        },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations, null, 2))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('crypto/subtle/digest/sha256.any.html')).toBe(true)
      expect(manager.get('crypto/subtle/digest/sha512.any.html')).toBe(false)
      expect(manager.get('crypto/subtle/encrypt/aes-gcm.any.html')).toEqual(['Encryption test fails'])
    })
  })

  describe('save', () => {
    it('should save expectations to file', async () => {
      const manager = new ExpectationManager(expectationPath)
      await manager.load().catch(() => {}) // Ignore if file doesn't exist
      manager.set('fetch/basic.any.html', true)

      await manager.save()

      const content = await fs.readFile(expectationPath, 'utf-8')
      const saved = JSON.parse(content)
      expect(saved.fetch['basic.any.html']).toBe(true)
    })

    it('should preserve existing expectations on save', async () => {
      const initial: ExpectationTree = {
        streams: { 'readable.any.html': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(initial, null, 2))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('fetch/basic.any.html', false)
      await manager.save()

      const content = await fs.readFile(expectationPath, 'utf-8')
      const saved = JSON.parse(content)
      expect(saved.streams['readable.any.html']).toBe(true)
      expect(saved.fetch['basic.any.html']).toBe(false)
    })

    it('should format JSON with 2-space indentation', async () => {
      const manager = new ExpectationManager(expectationPath)
      manager.set('test.any.html', true)
      await manager.save()

      const content = await fs.readFile(expectationPath, 'utf-8')
      expect(content).toContain('  ')
      expect(content).not.toContain('\t')
    })
  })

  describe('get', () => {
    it('should get expectation by path', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('fetch/basic.any.html')).toBe(true)
    })

    it('should return undefined for non-existent path', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('nonexistent/path.html')).toBeUndefined()
    })

    it('should handle deeply nested paths', async () => {
      const expectations: ExpectationTree = {
        a: { b: { c: { 'd.html': ['fail 1'] } } },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('a/b/c/d.html')).toEqual(['fail 1'])
    })

    it('should handle paths with special characters', async () => {
      const expectations: ExpectationTree = {
        encoding: { 'utf8-decode.any.html?1-100': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.get('encoding/utf8-decode.any.html?1-100')).toBe(true)
    })
  })

  describe('set', () => {
    it('should set expectation for path', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('fetch/basic.any.html', true)

      expect(manager.get('fetch/basic.any.html')).toBe(true)
    })

    it('should create nested structure automatically', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('a/b/c/test.html', true)

      const tree = manager.toJSON()
      expect((tree.a as ExpectationTree).b).toBeDefined()
      expect(((tree.a as ExpectationTree).b as ExpectationTree).c).toBeDefined()
    })

    it('should overwrite existing expectation', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('fetch/basic.any.html', false)

      expect(manager.get('fetch/basic.any.html')).toBe(false)
    })

    it('should set array of failing tests', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('fetch/basic.any.html', ['test 1 fails', 'test 2 fails'])

      expect(manager.get('fetch/basic.any.html')).toEqual(['test 1 fails', 'test 2 fails'])
    })
  })

  describe('diff', () => {
    it('should identify new passes (regressions fixed)', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': false }, // Expected to fail
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'fetch/basic.any.html',
          status: 'pass',
          cases: [{ name: 'test', status: 'pass' }],
        },
      ]

      const diff = manager.diff(results)

      expect(diff.newPasses).toContain('fetch/basic.any.html')
    })

    it('should identify new failures (regressions)', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': true }, // Expected to pass
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'fetch/basic.any.html',
          status: 'fail',
          cases: [{ name: 'test', status: 'fail', message: 'assertion failed' }],
        },
      ]

      const diff = manager.diff(results)

      expect(diff.newFailures).toContain('fetch/basic.any.html')
    })

    it('should track changes at test case level', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': ['test 2 fails'] }, // Only test 2 expected to fail
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'fetch/basic.any.html',
          status: 'fail',
          cases: [
            { name: 'test 1', status: 'fail', message: 'now fails' }, // New failure
            { name: 'test 2 fails', status: 'pass' }, // Now passes
          ],
        },
      ]

      const diff = manager.diff(results)

      expect(diff.changed).toContainEqual({
        test: 'fetch/basic.any.html::test 1',
        expected: 'pass',
        actual: 'fail',
      })
      expect(diff.changed).toContainEqual({
        test: 'fetch/basic.any.html::test 2 fails',
        expected: 'fail',
        actual: 'pass',
      })
    })

    it('should handle tests not in expectations', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'new/test.html',
          status: 'pass',
          cases: [{ name: 'new test', status: 'pass' }],
        },
      ]

      const diff = manager.diff(results)

      // New tests passing should be in newPasses
      expect(diff.newPasses).toContain('new/test.html')
    })

    it('should return empty diff when results match expectations', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': true },
        streams: { 'readable.any.html': ['fails'] },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'fetch/basic.any.html',
          status: 'pass',
          cases: [{ name: 'test', status: 'pass' }],
        },
        {
          path: 'streams/readable.any.html',
          status: 'fail',
          cases: [{ name: 'fails', status: 'fail' }],
        },
      ]

      const diff = manager.diff(results)

      expect(diff.newPasses).toHaveLength(0)
      expect(diff.newFailures).toHaveLength(0)
      expect(diff.changed).toHaveLength(0)
    })
  })

  describe('update', () => {
    it('should update expectations to match results', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': false },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'fetch/basic.any.html',
          status: 'pass',
          cases: [{ name: 'test', status: 'pass' }],
        },
      ]

      manager.update(results)

      expect(manager.get('fetch/basic.any.html')).toBe(true)
    })

    it('should add new tests to expectations', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'new/test.html',
          status: 'fail',
          cases: [
            { name: 'passing test', status: 'pass' },
            { name: 'failing test', status: 'fail' },
          ],
        },
      ]

      manager.update(results)

      expect(manager.get('new/test.html')).toEqual(['failing test'])
    })

    it('should set true when all tests pass', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'test.html',
          status: 'pass',
          cases: [
            { name: 'test 1', status: 'pass' },
            { name: 'test 2', status: 'pass' },
          ],
        },
      ]

      manager.update(results)

      expect(manager.get('test.html')).toBe(true)
    })

    it('should set false when harness error occurs', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'test.html',
          status: 'error',
          cases: [],
          harnessError: 'Script error before tests',
        },
      ]

      manager.update(results)

      expect(manager.get('test.html')).toBe(false)
    })

    it('should list failing test names when some tests fail', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      const results: TestFileResult[] = [
        {
          path: 'test.html',
          status: 'fail',
          cases: [
            { name: 'passing', status: 'pass' },
            { name: 'failing 1', status: 'fail' },
            { name: 'failing 2', status: 'fail' },
          ],
        },
      ]

      manager.update(results)

      expect(manager.get('test.html')).toEqual(['failing 1', 'failing 2'])
    })
  })

  describe('merge', () => {
    it('should merge another expectation tree', async () => {
      const initial: ExpectationTree = {
        fetch: { 'basic.any.html': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(initial))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      manager.merge({
        streams: { 'readable.any.html': true },
      })

      expect(manager.get('fetch/basic.any.html')).toBe(true)
      expect(manager.get('streams/readable.any.html')).toBe(true)
    })

    it('should overwrite conflicts when merging', async () => {
      const initial: ExpectationTree = {
        fetch: { 'basic.any.html': true },
      }
      await fs.writeFile(expectationPath, JSON.stringify(initial))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      manager.merge({
        fetch: { 'basic.any.html': false },
      })

      expect(manager.get('fetch/basic.any.html')).toBe(false)
    })

    it('should deep merge nested structures', async () => {
      const initial: ExpectationTree = {
        crypto: {
          subtle: { 'digest.any.html': true },
        },
      }
      await fs.writeFile(expectationPath, JSON.stringify(initial))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      manager.merge({
        crypto: {
          subtle: { 'encrypt.any.html': true },
        },
      })

      expect(manager.get('crypto/subtle/digest.any.html')).toBe(true)
      expect(manager.get('crypto/subtle/encrypt.any.html')).toBe(true)
    })
  })

  describe('toJSON', () => {
    it('should return the full expectation tree', async () => {
      const expectations: ExpectationTree = {
        fetch: { 'basic.any.html': true },
        streams: { 'readable.any.html': ['fail'] },
      }
      await fs.writeFile(expectationPath, JSON.stringify(expectations))

      const manager = new ExpectationManager(expectationPath)
      await manager.load()

      expect(manager.toJSON()).toEqual(expectations)
    })

    it('should reflect modifications', async () => {
      await fs.writeFile(expectationPath, '{}')

      const manager = new ExpectationManager(expectationPath)
      await manager.load()
      manager.set('test.html', true)

      const tree = manager.toJSON()
      expect(tree['test.html']).toBe(true)
    })
  })
})

describe('resultsToExpectation', () => {
  it('should return true when all cases pass', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'pass',
      cases: [
        { name: 'test 1', status: 'pass' },
        { name: 'test 2', status: 'pass' },
      ],
    }

    expect(resultsToExpectation(result)).toBe(true)
  })

  it('should return false when harness errors', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'error',
      cases: [],
      harnessError: 'Uncaught exception',
    }

    expect(resultsToExpectation(result)).toBe(false)
  })

  it('should return false when all cases fail', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'fail',
      cases: [
        { name: 'test 1', status: 'fail' },
        { name: 'test 2', status: 'fail' },
      ],
    }

    expect(resultsToExpectation(result)).toBe(false)
  })

  it('should return array of failing test names when some fail', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'fail',
      cases: [
        { name: 'passing', status: 'pass' },
        { name: 'failing one', status: 'fail' },
        { name: 'also failing', status: 'fail' },
      ],
    }

    expect(resultsToExpectation(result)).toEqual(['failing one', 'also failing'])
  })

  it('should handle timeout status as failure', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'fail',
      cases: [
        { name: 'slow test', status: 'timeout' },
        { name: 'fast test', status: 'pass' },
      ],
    }

    expect(resultsToExpectation(result)).toEqual(['slow test'])
  })

  it('should handle skip status as pass', () => {
    const result: TestFileResult = {
      path: 'test.html',
      status: 'pass',
      cases: [
        { name: 'skipped', status: 'skip' },
        { name: 'passing', status: 'pass' },
      ],
    }

    expect(resultsToExpectation(result)).toBe(true)
  })
})

describe('parseExpectationJson', () => {
  it('should parse valid JSON', () => {
    const json = JSON.stringify({
      fetch: { 'basic.any.html': true },
    })

    const tree = parseExpectationJson(json)

    expect(tree.fetch).toBeDefined()
    expect((tree.fetch as ExpectationTree)['basic.any.html']).toBe(true)
  })

  it('should throw on invalid JSON', () => {
    expect(() => parseExpectationJson('not json')).toThrow()
  })

  it('should handle empty object', () => {
    const tree = parseExpectationJson('{}')
    expect(tree).toEqual({})
  })

  it('should parse nested structure', () => {
    const json = JSON.stringify({
      a: {
        b: {
          c: ['fail 1', 'fail 2'],
        },
      },
    })

    const tree = parseExpectationJson(json)

    expect(((tree.a as ExpectationTree).b as ExpectationTree).c).toEqual(['fail 1', 'fail 2'])
  })

  it('should handle mixed value types', () => {
    const json = JSON.stringify({
      test1: true,
      test2: false,
      test3: ['fail'],
      nested: { test4: true },
    })

    const tree = parseExpectationJson(json)

    expect(tree.test1).toBe(true)
    expect(tree.test2).toBe(false)
    expect(tree.test3).toEqual(['fail'])
    expect((tree.nested as ExpectationTree).test4).toBe(true)
  })
})
