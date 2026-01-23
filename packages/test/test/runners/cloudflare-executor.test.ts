/**
 * CloudflareRemoteExecutor Tests
 *
 * Tests for the Cloudflare remote executor that runs tests against deployed
 * Cloudflare Workers.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  CloudflareRemoteExecutor,
  CloudflareExecutorError,
  createCloudflareExecutorFromEnv,
  type CloudflareExecutorConfig,
} from '../../src/runners/cloudflare-executor.js'

// Mock fetch globally
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

describe('CloudflareRemoteExecutor', () => {
  beforeEach(() => {
    mockFetch.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('constructor', () => {
    it('should create executor with valid config', () => {
      const config: CloudflareExecutorConfig = {
        workerUrl: 'https://conformance.example.workers.dev',
      }

      const executor = new CloudflareRemoteExecutor(config)

      expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
      expect(executor.target).toBe('cloudflare')
    })

    it('should throw if workerUrl is not provided', () => {
      expect(() => {
        new CloudflareRemoteExecutor({} as CloudflareExecutorConfig)
      }).toThrow('CloudflareRemoteExecutor requires a workerUrl')
    })

    it('should accept optional apiToken', () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        apiToken: 'test-token',
      })

      expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
    })

    it('should accept optional accountId', () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        accountId: 'abc123',
      })

      expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
    })

    it('should accept optional timeout', () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        timeout: 60000,
      })

      expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
    })

    it('should accept custom headers', () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        headers: {
          'X-Custom-Header': 'custom-value',
        },
      })

      expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
    })
  })

  describe('execute', () => {
    it('should POST test bundle to worker URL', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          results: [{ name: 'test', status: 'pass' }],
        }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      const bundle = 'test(() => assert_true(true), "test");'
      await executor.execute(bundle)

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const [url, options] = mockFetch.mock.calls[0]
      expect(url).toBe('https://conformance.example.workers.dev')
      expect(options.method).toBe('POST')
      expect(options.headers['Content-Type']).toBe('application/json')

      const body = JSON.parse(options.body)
      expect(body.code).toBe(bundle)
    })

    it('should return test results on success', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          results: [
            { name: 'passing test', status: 'pass' },
            { name: 'failing test', status: 'fail', message: 'assertion failed' },
          ],
        }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      const results = await executor.execute('test bundle')

      expect(results).toHaveLength(2)
      expect(results[0]).toEqual({ name: 'passing test', status: 'pass' })
      expect(results[1]).toEqual({
        name: 'failing test',
        status: 'fail',
        message: 'assertion failed',
      })
    })

    it('should include Authorization header when apiToken is provided', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, results: [] }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        apiToken: 'my-api-token',
      })

      await executor.execute('test bundle')

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Authorization': 'Bearer my-api-token',
          }),
        })
      )
    })

    it('should include CF-Account-ID header when accountId is provided', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, results: [] }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        accountId: 'account-123',
      })

      await executor.execute('test bundle')

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            'CF-Account-ID': 'account-123',
          }),
        })
      )
    })

    it('should throw CloudflareExecutorError on HTTP error', async () => {
      // Mock two calls - one for each expect
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => 'Worker crashed',
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      await expect(executor.execute('test bundle')).rejects.toThrow(CloudflareExecutorError)

      // Reset for second test
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => 'Worker crashed',
      })

      await expect(executor.execute('test bundle')).rejects.toThrow(/status 500/)
    })

    it('should return harness error result when worker reports error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: false,
          results: [],
          error: 'Syntax error in test bundle',
        }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      const results = await executor.execute('invalid { bundle')

      expect(results).toHaveLength(1)
      expect(results[0].status).toBe('fail')
      expect(results[0].message).toContain('Syntax error')
    })

    it('should handle timeout and return timeout results', async () => {
      // Create a mock that never resolves until aborted
      mockFetch.mockImplementationOnce((_url, options) => {
        return new Promise((_, reject) => {
          options?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        timeout: 50, // Very short timeout
      })

      const bundle = 'promise_test(async () => { await sleep(10000); }, "slow test");'
      const results = await executor.execute(bundle)

      expect(results[0].status).toBe('timeout')
    })

    it('should extract test names from bundle on timeout', async () => {
      mockFetch.mockImplementationOnce((_url, options) => {
        return new Promise((_, reject) => {
          options?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        timeout: 50,
      })

      const bundle = `
        test(() => {}, "first test");
        promise_test(async () => {}, "second test");
        async_test((t) => { t.done(); }, "third test");
      `
      const results = await executor.execute(bundle)

      expect(results).toHaveLength(3)
      expect(results.map(r => r.name)).toEqual(['first test', 'second test', 'third test'])
      expect(results.every(r => r.status === 'timeout')).toBe(true)
    })

    it('should throw after dispose is called', async () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      await executor.dispose()

      await expect(executor.execute('test bundle')).rejects.toThrow('Executor has been disposed')
    })

    it('should respect custom timeout parameter', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, results: [] }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        timeout: 5000, // Default timeout
      })

      await executor.execute('test bundle', 60000) // Custom timeout

      // Verify the request body contains the custom timeout
      const callArgs = mockFetch.mock.calls[0]
      const body = JSON.parse(callArgs[1].body)
      expect(body.timeout).toBe(60000)
    })

    it('should normalize result statuses', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          results: [
            { name: 'test1', status: 'pass' },
            { name: 'test2', status: 'fail' },
            { name: 'test3', status: 'skip' },
            { name: 'test4', status: 'timeout' },
            { name: 'test5', status: 'unknown' }, // Invalid status
          ],
        }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      const results = await executor.execute('test bundle')

      expect(results[0].status).toBe('pass')
      expect(results[1].status).toBe('fail')
      expect(results[2].status).toBe('skip')
      expect(results[3].status).toBe('timeout')
      expect(results[4].status).toBe('fail') // Unknown normalized to fail
    })

    it('should handle network errors', async () => {
      const networkError = new TypeError('fetch failed')
      mockFetch.mockRejectedValue(networkError)

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      await expect(executor.execute('test bundle')).rejects.toThrow(CloudflareExecutorError)

      // The error message wraps the original
      try {
        await executor.execute('test bundle')
      } catch (err) {
        expect((err as CloudflareExecutorError).message).toContain('Network error')
      }
    })

    it('should handle empty results array', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          results: [],
        }),
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      const results = await executor.execute('// empty test file')

      expect(results).toEqual([])
    })
  })

  describe('dispose', () => {
    it('should not throw on first dispose', async () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      await expect(executor.dispose()).resolves.not.toThrow()
    })

    it('should be idempotent (safe to call multiple times)', async () => {
      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
      })

      await executor.dispose()
      await executor.dispose()
      await executor.dispose()

      // Should not throw
      expect(true).toBe(true)
    })

    it('should abort pending request on dispose', async () => {
      let abortCalled = false

      mockFetch.mockImplementationOnce((_url, options) => {
        return new Promise((_, reject) => {
          options?.signal?.addEventListener('abort', () => {
            abortCalled = true
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
      })

      const executor = new CloudflareRemoteExecutor({
        workerUrl: 'https://conformance.example.workers.dev',
        timeout: 60000, // Long timeout
      })

      // Start execution but don't await
      const executePromise = executor.execute('test bundle').catch(() => {})

      // Give it a moment to start
      await new Promise(r => setTimeout(r, 10))

      // Dispose should abort the request
      await executor.dispose()

      await executePromise

      expect(abortCalled).toBe(true)
    })
  })
})

describe('CloudflareExecutorError', () => {
  it('should have correct name', () => {
    const error = new CloudflareExecutorError('test error')
    expect(error.name).toBe('CloudflareExecutorError')
  })

  it('should include status code', () => {
    const error = new CloudflareExecutorError('test error', 500)
    expect(error.statusCode).toBe(500)
  })

  it('should include response body', () => {
    const error = new CloudflareExecutorError('test error', 500, 'error details')
    expect(error.response).toBe('error details')
  })

  it('should be instanceof Error', () => {
    const error = new CloudflareExecutorError('test error')
    expect(error).toBeInstanceOf(Error)
  })
})

describe('createCloudflareExecutorFromEnv', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('should return null if CLOUDFLARE_WORKER_URL is not set', () => {
    delete process.env.CLOUDFLARE_WORKER_URL

    const executor = createCloudflareExecutorFromEnv()

    expect(executor).toBeNull()
  })

  it('should create executor when CLOUDFLARE_WORKER_URL is set', () => {
    process.env.CLOUDFLARE_WORKER_URL = 'https://conformance.example.workers.dev'

    const executor = createCloudflareExecutorFromEnv()

    expect(executor).toBeInstanceOf(CloudflareRemoteExecutor)
  })

  it('should use CLOUDFLARE_API_TOKEN from env', () => {
    process.env.CLOUDFLARE_WORKER_URL = 'https://conformance.example.workers.dev'
    process.env.CLOUDFLARE_API_TOKEN = 'env-token'

    const executor = createCloudflareExecutorFromEnv()

    expect(executor).not.toBeNull()
    // The token is used internally when making requests
  })

  it('should use CLOUDFLARE_ACCOUNT_ID from env', () => {
    process.env.CLOUDFLARE_WORKER_URL = 'https://conformance.example.workers.dev'
    process.env.CLOUDFLARE_ACCOUNT_ID = 'env-account-id'

    const executor = createCloudflareExecutorFromEnv()

    expect(executor).not.toBeNull()
  })

  it('should parse CLOUDFLARE_EXECUTOR_TIMEOUT from env', () => {
    process.env.CLOUDFLARE_WORKER_URL = 'https://conformance.example.workers.dev'
    process.env.CLOUDFLARE_EXECUTOR_TIMEOUT = '60000'

    const executor = createCloudflareExecutorFromEnv()

    expect(executor).not.toBeNull()
  })
})
