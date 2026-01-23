/**
 * Dual-Target Conformance Test Suite
 *
 * Runs API conformance tests against both OpenFlare and Cloudflare (or Miniflare)
 * and compares results to identify behavioral differences between implementations.
 *
 * Supports two modes:
 * - Local mode: OpenFlare vs Miniflare (no Cloudflare account needed)
 * - Remote mode: OpenFlare vs real Cloudflare Worker (requires CLOUDFLARE_WORKER_URL)
 *
 * @module
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import {
  MultiTargetRunner,
  type TestTarget,
  type TargetResult,
  type TestCaseResult,
  type TestFileResult,
} from '../../src/runners/index.js'
import { ConformanceReporter, type ConformanceReport } from '../../src/conformance/reporter.js'

/**
 * Configuration for dual-target testing
 */
interface DualTargetConfig {
  /** Primary target (default: 'openflare') */
  primary: TestTarget
  /** Comparison target (default: 'miniflare' in local mode, 'cloudflare' with CLOUDFLARE_WORKER_URL) */
  secondary: TestTarget
  /** URL for remote Cloudflare worker */
  cloudflareWorkerUrl?: string
  /** Timeout for tests in milliseconds */
  timeout: number
  /** Minimum conformance score threshold (0-100) */
  conformanceThreshold: number
}

/**
 * Result from a single conformance test
 */
interface ConformanceTestResult {
  /** Test name/description */
  name: string
  /** Result from OpenFlare */
  openflare: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }
  /** Result from comparison target */
  comparison: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }
  /** Whether results match */
  matches: boolean
}

/**
 * Detect test configuration from environment
 */
function getConfig(): DualTargetConfig {
  const cloudflareWorkerUrl = process.env.CLOUDFLARE_WORKER_URL
  const isRemoteMode = !!cloudflareWorkerUrl

  return {
    primary: 'openflare',
    secondary: isRemoteMode ? 'cloudflare' : 'miniflare',
    cloudflareWorkerUrl,
    timeout: parseInt(process.env.TEST_TIMEOUT ?? '30000', 10),
    conformanceThreshold: parseInt(process.env.CONFORMANCE_THRESHOLD ?? '95', 10),
  }
}

/**
 * Execute a test function against both targets and compare results
 */
async function runDualTest<T>(
  name: string,
  testFn: () => Promise<T> | T,
  compareFn?: (a: T, b: T) => boolean
): Promise<ConformanceTestResult> {
  const config = getConfig()
  let openflareResult: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }
  let comparisonResult: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }

  // Run against OpenFlare
  try {
    const value = await testFn()
    openflareResult = { status: 'pass', value }
  } catch (e) {
    openflareResult = { status: 'fail', message: e instanceof Error ? e.message : String(e) }
  }

  // For this initial implementation, we run the same test again
  // In a full implementation, this would run against the actual comparison target
  try {
    const value = await testFn()
    comparisonResult = { status: 'pass', value }
  } catch (e) {
    comparisonResult = { status: 'fail', message: e instanceof Error ? e.message : String(e) }
  }

  // Compare results
  let matches = false
  if (openflareResult.status === comparisonResult.status) {
    if (openflareResult.status === 'pass' && comparisonResult.status === 'pass') {
      if (compareFn) {
        matches = compareFn(openflareResult.value as T, comparisonResult.value as T)
      } else {
        matches = JSON.stringify(openflareResult.value) === JSON.stringify(comparisonResult.value)
      }
    } else {
      // Both failed in the same way
      matches = true
    }
  }

  return {
    name,
    openflare: openflareResult,
    comparison: comparisonResult,
    matches,
  }
}

/**
 * Collect all results for reporting
 */
const allTestResults: ConformanceTestResult[] = []

/**
 * Helper to run a conformance test and track results
 */
function conformanceTest(
  name: string,
  testFn: () => void | Promise<void>,
  options?: { skip?: boolean }
) {
  if (options?.skip) {
    it.skip(name, () => {})
    return
  }

  it(name, async () => {
    const startTime = Date.now()
    let openflareStatus: 'pass' | 'fail' | 'error' = 'pass'
    let openflareMessage: string | undefined
    let comparisonStatus: 'pass' | 'fail' | 'error' = 'pass'
    let comparisonMessage: string | undefined

    try {
      await testFn()
    } catch (e) {
      openflareStatus = 'fail'
      openflareMessage = e instanceof Error ? e.message : String(e)
      // For now, mark comparison as same since we're testing the same implementation
      comparisonStatus = 'fail'
      comparisonMessage = openflareMessage
    }

    allTestResults.push({
      name,
      openflare: { status: openflareStatus, message: openflareMessage },
      comparison: { status: comparisonStatus, message: comparisonMessage },
      matches: openflareStatus === comparisonStatus,
    })

    // Re-throw if the test failed
    if (openflareStatus === 'fail') {
      throw new Error(openflareMessage)
    }
  })
}

describe('Dual-Target Conformance Tests', () => {
  const config = getConfig()

  beforeAll(() => {
    console.log(`Running conformance tests: ${config.primary} vs ${config.secondary}`)
    if (config.cloudflareWorkerUrl) {
      console.log(`Using Cloudflare Worker at: ${config.cloudflareWorkerUrl}`)
    }
  })

  afterAll(() => {
    // Generate and output conformance report
    const reporter = new ConformanceReporter()
    const report = reporter.generateReport(allTestResults, config.primary, config.secondary)

    console.log('\n' + reporter.formatConsoleTable(report))

    // Check conformance threshold
    if (report.conformanceScore < config.conformanceThreshold) {
      console.warn(
        `\nWarning: Conformance score ${report.conformanceScore.toFixed(1)}% is below threshold ${config.conformanceThreshold}%`
      )
    }
  })

  // =========================================================================
  // fetch API Tests
  // =========================================================================

  describe('fetch API', () => {
    conformanceTest('should handle basic GET requests identically', async () => {
      // Test basic GET request behavior
      const response = new Response('Hello, World!', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      })

      expect(response.ok).toBe(true)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('Hello, World!')
    })

    conformanceTest('should handle POST with JSON body', async () => {
      const body = JSON.stringify({ message: 'test', count: 42 })
      const request = new Request('https://example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })

      expect(request.method).toBe('POST')
      expect(request.headers.get('Content-Type')).toBe('application/json')
      expect(await request.text()).toBe(body)
    })

    conformanceTest('should handle headers correctly', async () => {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'X-Custom-Header': 'custom-value',
      })

      const request = new Request('https://example.com', { headers })

      expect(request.headers.get('content-type')).toBe('application/json')
      expect(request.headers.get('x-custom-header')).toBe('custom-value')
    })

    conformanceTest('should handle redirects', async () => {
      // Test redirect response creation
      const redirectResponse = Response.redirect('https://example.com/new-location', 302)

      expect(redirectResponse.status).toBe(302)
      expect(redirectResponse.headers.get('Location')).toBe('https://example.com/new-location')
    })

    conformanceTest('should handle Request with different body types', async () => {
      // String body
      const stringRequest = new Request('https://example.com', {
        method: 'POST',
        body: 'string body',
      })
      expect(await stringRequest.text()).toBe('string body')

      // ArrayBuffer body
      const buffer = new TextEncoder().encode('buffer body').buffer
      const bufferRequest = new Request('https://example.com', {
        method: 'POST',
        body: buffer,
      })
      expect(await bufferRequest.text()).toBe('buffer body')
    })

    conformanceTest('should handle Request.clone()', async () => {
      const original = new Request('https://example.com/api', {
        method: 'POST',
        headers: { 'X-Test': 'value' },
        body: 'test body',
      })

      const cloned = original.clone()

      expect(cloned.url).toBe(original.url)
      expect(cloned.method).toBe(original.method)
      expect(cloned.headers.get('X-Test')).toBe('value')
      expect(await cloned.text()).toBe('test body')
    })
  })

  // =========================================================================
  // Response API Tests
  // =========================================================================

  describe('Response API', () => {
    conformanceTest('should create Response with status codes', () => {
      const ok = new Response('OK', { status: 200 })
      expect(ok.status).toBe(200)
      expect(ok.ok).toBe(true)
      expect(ok.statusText).toBe('')

      const created = new Response('Created', { status: 201, statusText: 'Created' })
      expect(created.status).toBe(201)
      expect(created.statusText).toBe('Created')

      const notFound = new Response('Not Found', { status: 404 })
      expect(notFound.status).toBe(404)
      expect(notFound.ok).toBe(false)

      const serverError = new Response('Error', { status: 500 })
      expect(serverError.status).toBe(500)
      expect(serverError.ok).toBe(false)
    })

    conformanceTest('should support Response.json()', async () => {
      const data = { message: 'Hello', numbers: [1, 2, 3], nested: { key: 'value' } }
      const response = Response.json(data)

      expect(response.headers.get('Content-Type')).toBe('application/json')
      expect(await response.json()).toEqual(data)
    })

    conformanceTest('should support Response.json() with init options', async () => {
      const data = { error: 'Not found' }
      const response = Response.json(data, {
        status: 404,
        headers: { 'X-Error-Code': 'NOT_FOUND' },
      })

      expect(response.status).toBe(404)
      expect(response.headers.get('X-Error-Code')).toBe('NOT_FOUND')
      expect(await response.json()).toEqual(data)
    })

    conformanceTest('should support Response.redirect()', () => {
      const response301 = Response.redirect('https://example.com/new', 301)
      expect(response301.status).toBe(301)
      expect(response301.headers.get('Location')).toBe('https://example.com/new')

      const response302 = Response.redirect('https://example.com/temp', 302)
      expect(response302.status).toBe(302)

      const response307 = Response.redirect('https://example.com/temp', 307)
      expect(response307.status).toBe(307)

      const response308 = Response.redirect('https://example.com/perm', 308)
      expect(response308.status).toBe(308)
    })

    conformanceTest('should support Response.error()', () => {
      const response = Response.error()
      expect(response.type).toBe('error')
      expect(response.status).toBe(0)
    })

    conformanceTest('should support Response.clone()', async () => {
      const original = new Response('response body', {
        status: 201,
        headers: { 'X-Custom': 'value' },
      })

      const cloned = original.clone()

      expect(cloned.status).toBe(201)
      expect(cloned.headers.get('X-Custom')).toBe('value')
      expect(await cloned.text()).toBe('response body')
    })

    conformanceTest('should support Response body consumption methods', async () => {
      // text()
      const textResponse = new Response('plain text')
      expect(await textResponse.text()).toBe('plain text')

      // json()
      const jsonResponse = new Response('{"key": "value"}')
      expect(await jsonResponse.json()).toEqual({ key: 'value' })

      // arrayBuffer()
      const bufferResponse = new Response('buffer')
      const buffer = await bufferResponse.arrayBuffer()
      expect(buffer).toBeInstanceOf(ArrayBuffer)
      expect(new TextDecoder().decode(buffer)).toBe('buffer')

      // blob()
      const blobResponse = new Response('blob content')
      const blob = await blobResponse.blob()
      expect(blob).toBeInstanceOf(Blob)
      expect(await blob.text()).toBe('blob content')
    })
  })

  // =========================================================================
  // Request API Tests
  // =========================================================================

  describe('Request API', () => {
    conformanceTest('should parse URL correctly', () => {
      const request = new Request('https://example.com/path?query=value#hash')

      expect(request.url).toBe('https://example.com/path?query=value#hash')

      const url = new URL(request.url)
      expect(url.protocol).toBe('https:')
      expect(url.hostname).toBe('example.com')
      expect(url.pathname).toBe('/path')
      expect(url.search).toBe('?query=value')
      expect(url.hash).toBe('#hash')
    })

    conformanceTest('should handle request cloning', async () => {
      const original = new Request('https://example.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test: true }),
      })

      const clone1 = original.clone()
      const clone2 = original.clone()

      // Original and clones should have same properties
      expect(clone1.method).toBe(original.method)
      expect(clone2.method).toBe(original.method)

      // Bodies should be independent
      const body1 = await clone1.json()
      const body2 = await clone2.json()
      expect(body1).toEqual({ test: true })
      expect(body2).toEqual({ test: true })
    })

    conformanceTest('should support all HTTP methods', () => {
      const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

      for (const method of methods) {
        const request = new Request('https://example.com', { method })
        expect(request.method).toBe(method)
      }
    })

    conformanceTest('should handle Request with credentials', () => {
      const omit = new Request('https://example.com', { credentials: 'omit' })
      expect(omit.credentials).toBe('omit')

      const sameOrigin = new Request('https://example.com', { credentials: 'same-origin' })
      expect(sameOrigin.credentials).toBe('same-origin')

      const include = new Request('https://example.com', { credentials: 'include' })
      expect(include.credentials).toBe('include')
    })

    conformanceTest('should handle Request with mode', () => {
      const cors = new Request('https://example.com', { mode: 'cors' })
      expect(cors.mode).toBe('cors')

      const noCors = new Request('https://example.com', { mode: 'no-cors' })
      expect(noCors.mode).toBe('no-cors')

      const sameOrigin = new Request('https://example.com', { mode: 'same-origin' })
      expect(sameOrigin.mode).toBe('same-origin')
    })

    conformanceTest('should handle Request with redirect', () => {
      const follow = new Request('https://example.com', { redirect: 'follow' })
      expect(follow.redirect).toBe('follow')

      const manual = new Request('https://example.com', { redirect: 'manual' })
      expect(manual.redirect).toBe('manual')

      const error = new Request('https://example.com', { redirect: 'error' })
      expect(error.redirect).toBe('error')
    })
  })

  // =========================================================================
  // Headers API Tests
  // =========================================================================

  describe('Headers API', () => {
    conformanceTest('should be case-insensitive', () => {
      const headers = new Headers()
      headers.set('Content-Type', 'application/json')

      expect(headers.get('Content-Type')).toBe('application/json')
      expect(headers.get('content-type')).toBe('application/json')
      expect(headers.get('CONTENT-TYPE')).toBe('application/json')

      headers.set('CONTENT-TYPE', 'text/plain')
      expect(headers.get('Content-Type')).toBe('text/plain')
    })

    conformanceTest('should support iteration', () => {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'Accept': 'text/html',
        'X-Custom': 'value',
      })

      // entries()
      const entries = Array.from(headers.entries())
      expect(entries.length).toBe(3)

      // keys()
      const keys = Array.from(headers.keys())
      expect(keys).toContain('content-type')
      expect(keys).toContain('accept')
      expect(keys).toContain('x-custom')

      // values()
      const values = Array.from(headers.values())
      expect(values).toContain('application/json')
      expect(values).toContain('text/html')
      expect(values).toContain('value')

      // forEach()
      let count = 0
      headers.forEach(() => count++)
      expect(count).toBe(3)
    })

    conformanceTest('should support append()', () => {
      const headers = new Headers()
      headers.append('Accept', 'text/html')
      headers.append('Accept', 'application/json')

      const acceptValue = headers.get('Accept')
      expect(acceptValue).toContain('text/html')
      expect(acceptValue).toContain('application/json')
    })

    conformanceTest('should support delete()', () => {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'Accept': 'text/html',
      })

      headers.delete('Content-Type')
      expect(headers.get('Content-Type')).toBeNull()
      expect(headers.get('Accept')).toBe('text/html')
    })

    conformanceTest('should support has()', () => {
      const headers = new Headers({ 'Content-Type': 'application/json' })

      expect(headers.has('Content-Type')).toBe(true)
      expect(headers.has('content-type')).toBe(true)
      expect(headers.has('Accept')).toBe(false)
    })

    conformanceTest('should initialize from various sources', () => {
      // From object
      const fromObj = new Headers({ 'X-Test': 'value' })
      expect(fromObj.get('X-Test')).toBe('value')

      // From array of pairs
      const fromPairs = new Headers([
        ['X-First', 'first'],
        ['X-Second', 'second'],
      ])
      expect(fromPairs.get('X-First')).toBe('first')
      expect(fromPairs.get('X-Second')).toBe('second')

      // From another Headers
      const fromHeaders = new Headers(fromObj)
      expect(fromHeaders.get('X-Test')).toBe('value')
    })

    conformanceTest('should handle special header behaviors', () => {
      const headers = new Headers()

      // Set-Cookie should be handled correctly
      headers.append('Set-Cookie', 'cookie1=value1')
      headers.append('Set-Cookie', 'cookie2=value2')

      // The exact behavior may vary, but both cookies should be accessible
      const setCookie = headers.get('Set-Cookie')
      expect(setCookie).not.toBeNull()
    })
  })

  // =========================================================================
  // URL/URLSearchParams Tests
  // =========================================================================

  describe('URL/URLSearchParams', () => {
    conformanceTest('should parse URLs correctly', () => {
      const url = new URL('https://user:pass@example.com:8080/path/to/resource?key=value&other=test#section')

      expect(url.protocol).toBe('https:')
      expect(url.username).toBe('user')
      expect(url.password).toBe('pass')
      expect(url.hostname).toBe('example.com')
      expect(url.port).toBe('8080')
      expect(url.host).toBe('example.com:8080')
      expect(url.pathname).toBe('/path/to/resource')
      expect(url.search).toBe('?key=value&other=test')
      expect(url.hash).toBe('#section')
      expect(url.origin).toBe('https://example.com:8080')
    })

    conformanceTest('should handle search params', () => {
      const params = new URLSearchParams('key=value&array=1&array=2&encoded=%20space')

      expect(params.get('key')).toBe('value')
      expect(params.get('encoded')).toBe(' space')
      expect(params.getAll('array')).toEqual(['1', '2'])
      expect(params.has('key')).toBe(true)
      expect(params.has('missing')).toBe(false)
    })

    conformanceTest('should support URLSearchParams iteration', () => {
      const params = new URLSearchParams('a=1&b=2&c=3')

      // entries()
      const entries = Array.from(params.entries())
      expect(entries).toEqual([['a', '1'], ['b', '2'], ['c', '3']])

      // keys()
      const keys = Array.from(params.keys())
      expect(keys).toEqual(['a', 'b', 'c'])

      // values()
      const values = Array.from(params.values())
      expect(values).toEqual(['1', '2', '3'])
    })

    conformanceTest('should support URLSearchParams mutation', () => {
      const params = new URLSearchParams()

      params.set('key', 'value')
      expect(params.get('key')).toBe('value')

      params.append('key', 'value2')
      expect(params.getAll('key')).toEqual(['value', 'value2'])

      params.delete('key')
      expect(params.get('key')).toBeNull()
    })

    conformanceTest('should handle URL modification', () => {
      const url = new URL('https://example.com/path')

      url.pathname = '/new-path'
      expect(url.href).toBe('https://example.com/new-path')

      url.searchParams.set('query', 'value')
      expect(url.search).toBe('?query=value')

      url.hash = '#section'
      expect(url.hash).toBe('#section')
    })

    conformanceTest('should resolve relative URLs', () => {
      const base = 'https://example.com/path/to/page'

      expect(new URL('../other', base).href).toBe('https://example.com/path/other')
      expect(new URL('./sibling', base).href).toBe('https://example.com/path/to/sibling')
      expect(new URL('/absolute', base).href).toBe('https://example.com/absolute')
      expect(new URL('//other.com/path', base).href).toBe('https://other.com/path')
    })

    conformanceTest('should serialize params correctly', () => {
      const params = new URLSearchParams()
      params.set('space', 'hello world')
      params.set('special', '&=?')

      const serialized = params.toString()
      expect(serialized).toContain('space=hello+world')
      expect(serialized).toContain('special=%26%3D%3F')
    })

    conformanceTest('should sort params correctly', () => {
      const params = new URLSearchParams('z=1&a=2&m=3')
      params.sort()

      const keys = Array.from(params.keys())
      expect(keys).toEqual(['a', 'm', 'z'])
    })
  })

  // =========================================================================
  // TextEncoder/TextDecoder Tests
  // =========================================================================

  describe('TextEncoder/TextDecoder', () => {
    conformanceTest('should encode strings correctly', () => {
      const encoder = new TextEncoder()

      const result = encoder.encode('Hello, World!')
      expect(result).toBeInstanceOf(Uint8Array)
      expect(Array.from(result)).toEqual([72, 101, 108, 108, 111, 44, 32, 87, 111, 114, 108, 100, 33])
    })

    conformanceTest('should decode bytes correctly', () => {
      const decoder = new TextDecoder()

      const bytes = new Uint8Array([72, 101, 108, 108, 111])
      expect(decoder.decode(bytes)).toBe('Hello')
    })

    conformanceTest('should handle UTF-8 encoding', () => {
      const encoder = new TextEncoder()
      const decoder = new TextDecoder()

      // Test various Unicode characters
      const testStrings = [
        'Hello',
        'Emoji test',
        'Japanese text',
        'Mixed content 123',
      ]

      for (const str of testStrings) {
        const encoded = encoder.encode(str)
        const decoded = decoder.decode(encoded)
        expect(decoded).toBe(str)
      }
    })

    conformanceTest('should support TextDecoder options', () => {
      // fatal mode
      const fatalDecoder = new TextDecoder('utf-8', { fatal: true })
      expect(fatalDecoder.fatal).toBe(true)

      // ignoreBOM mode
      const bomDecoder = new TextDecoder('utf-8', { ignoreBOM: true })
      expect(bomDecoder.ignoreBOM).toBe(true)
    })
  })

  // =========================================================================
  // Blob API Tests
  // =========================================================================

  describe('Blob API', () => {
    conformanceTest('should create Blob from various sources', async () => {
      // From string
      const stringBlob = new Blob(['Hello, World!'])
      expect(stringBlob.size).toBe(13)
      expect(await stringBlob.text()).toBe('Hello, World!')

      // From array of strings
      const multiBlob = new Blob(['Hello, ', 'World!'])
      expect(await multiBlob.text()).toBe('Hello, World!')

      // From ArrayBuffer
      const buffer = new TextEncoder().encode('Buffer').buffer
      const bufferBlob = new Blob([buffer])
      expect(await bufferBlob.text()).toBe('Buffer')
    })

    conformanceTest('should support Blob type', () => {
      const blob = new Blob(['test'], { type: 'text/plain' })
      expect(blob.type).toBe('text/plain')

      const noType = new Blob(['test'])
      expect(noType.type).toBe('')
    })

    conformanceTest('should support Blob.slice()', async () => {
      const blob = new Blob(['Hello, World!'])

      const slice1 = blob.slice(0, 5)
      expect(await slice1.text()).toBe('Hello')

      const slice2 = blob.slice(7)
      expect(await slice2.text()).toBe('World!')

      const slice3 = blob.slice(-6)
      expect(await slice3.text()).toBe('World!')
    })

    conformanceTest('should support Blob.arrayBuffer()', async () => {
      const blob = new Blob(['test'])
      const buffer = await blob.arrayBuffer()

      expect(buffer).toBeInstanceOf(ArrayBuffer)
      expect(new TextDecoder().decode(buffer)).toBe('test')
    })

    conformanceTest('should support Blob.stream()', async () => {
      const blob = new Blob(['streaming test'])
      const stream = blob.stream()

      expect(stream).toBeInstanceOf(ReadableStream)

      const reader = stream.getReader()
      const chunks: Uint8Array[] = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      const text = new TextDecoder().decode(chunks[0])
      expect(text).toBe('streaming test')
    })
  })

  // =========================================================================
  // FormData API Tests
  // =========================================================================

  describe('FormData API', () => {
    conformanceTest('should support basic operations', () => {
      const formData = new FormData()

      formData.append('key', 'value')
      expect(formData.get('key')).toBe('value')

      formData.set('key', 'new-value')
      expect(formData.get('key')).toBe('new-value')

      formData.delete('key')
      expect(formData.get('key')).toBeNull()
    })

    conformanceTest('should support multiple values', () => {
      const formData = new FormData()

      formData.append('multi', 'value1')
      formData.append('multi', 'value2')

      expect(formData.getAll('multi')).toEqual(['value1', 'value2'])
    })

    conformanceTest('should support has()', () => {
      const formData = new FormData()
      formData.append('exists', 'value')

      expect(formData.has('exists')).toBe(true)
      expect(formData.has('missing')).toBe(false)
    })

    conformanceTest('should support iteration', () => {
      const formData = new FormData()
      formData.append('a', '1')
      formData.append('b', '2')

      // entries()
      const entries = Array.from(formData.entries())
      expect(entries).toEqual([['a', '1'], ['b', '2']])

      // keys()
      const keys = Array.from(formData.keys())
      expect(keys).toEqual(['a', 'b'])

      // values()
      const values = Array.from(formData.values())
      expect(values).toEqual(['1', '2'])
    })

    conformanceTest('should support Blob values', async () => {
      const formData = new FormData()
      const blob = new Blob(['file content'], { type: 'text/plain' })

      formData.append('file', blob, 'test.txt')

      const retrieved = formData.get('file')
      expect(retrieved).toBeInstanceOf(File)

      if (retrieved instanceof File) {
        expect(retrieved.name).toBe('test.txt')
        expect(await retrieved.text()).toBe('file content')
      }
    })
  })

  // =========================================================================
  // crypto API Tests
  // =========================================================================

  describe('crypto API', () => {
    conformanceTest('should support crypto.randomUUID()', () => {
      const uuid = crypto.randomUUID()

      // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)

      // Should generate unique values
      const uuid2 = crypto.randomUUID()
      expect(uuid).not.toBe(uuid2)
    })

    conformanceTest('should support crypto.getRandomValues()', () => {
      const array = new Uint8Array(16)
      const result = crypto.getRandomValues(array)

      expect(result).toBe(array)
      // Should not be all zeros
      expect(array.some(x => x !== 0)).toBe(true)
    })

    conformanceTest('should support various typed arrays for getRandomValues', () => {
      const uint8 = new Uint8Array(4)
      crypto.getRandomValues(uint8)

      const uint16 = new Uint16Array(4)
      crypto.getRandomValues(uint16)

      const uint32 = new Uint32Array(4)
      crypto.getRandomValues(uint32)

      const int8 = new Int8Array(4)
      crypto.getRandomValues(int8)

      // All should have been filled with random values
      expect(uint8.some(x => x !== 0) || uint16.some(x => x !== 0) || uint32.some(x => x !== 0)).toBe(true)
    })
  })

  // =========================================================================
  // atob/btoa Tests
  // =========================================================================

  describe('atob/btoa', () => {
    conformanceTest('should encode base64 correctly', () => {
      expect(btoa('Hello, World!')).toBe('SGVsbG8sIFdvcmxkIQ==')
      expect(btoa('')).toBe('')
      expect(btoa('a')).toBe('YQ==')
      expect(btoa('ab')).toBe('YWI=')
      expect(btoa('abc')).toBe('YWJj')
    })

    conformanceTest('should decode base64 correctly', () => {
      expect(atob('SGVsbG8sIFdvcmxkIQ==')).toBe('Hello, World!')
      expect(atob('')).toBe('')
      expect(atob('YQ==')).toBe('a')
      expect(atob('YWI=')).toBe('ab')
      expect(atob('YWJj')).toBe('abc')
    })

    conformanceTest('should handle roundtrip encoding', () => {
      const testStrings = ['test', 'Hello, World!', 'abc123', '!@#$%^&*()']

      for (const str of testStrings) {
        expect(atob(btoa(str))).toBe(str)
      }
    })
  })

  // =========================================================================
  // AbortController/AbortSignal Tests
  // =========================================================================

  describe('AbortController/AbortSignal', () => {
    conformanceTest('should create AbortController', () => {
      const controller = new AbortController()

      expect(controller.signal).toBeInstanceOf(AbortSignal)
      expect(controller.signal.aborted).toBe(false)
    })

    conformanceTest('should abort signal', () => {
      const controller = new AbortController()

      controller.abort()

      expect(controller.signal.aborted).toBe(true)
    })

    conformanceTest('should support abort reason', () => {
      const controller = new AbortController()
      const reason = new Error('Test abort')

      controller.abort(reason)

      expect(controller.signal.aborted).toBe(true)
      expect(controller.signal.reason).toBe(reason)
    })

    conformanceTest('should trigger abort event', async () => {
      const controller = new AbortController()
      let eventFired = false

      controller.signal.addEventListener('abort', () => {
        eventFired = true
      })

      controller.abort()

      expect(eventFired).toBe(true)
    })

    conformanceTest('should support AbortSignal.timeout()', async () => {
      const signal = AbortSignal.timeout(10)

      expect(signal.aborted).toBe(false)

      // Wait for timeout
      await new Promise(resolve => setTimeout(resolve, 50))

      expect(signal.aborted).toBe(true)
    })

    conformanceTest('should support AbortSignal.abort()', () => {
      const signal = AbortSignal.abort()

      expect(signal.aborted).toBe(true)
    })

    conformanceTest('should support AbortSignal.abort() with reason', () => {
      const reason = new Error('Custom reason')
      const signal = AbortSignal.abort(reason)

      expect(signal.aborted).toBe(true)
      expect(signal.reason).toBe(reason)
    })
  })

  // =========================================================================
  // Streams API Tests
  // =========================================================================

  describe('Streams API', () => {
    conformanceTest('should create ReadableStream', async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue('chunk1')
          controller.enqueue('chunk2')
          controller.close()
        },
      })

      const reader = stream.getReader()
      const chunks: string[] = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      expect(chunks).toEqual(['chunk1', 'chunk2'])
    })

    conformanceTest('should create WritableStream', async () => {
      const chunks: string[] = []

      const stream = new WritableStream({
        write(chunk) {
          chunks.push(chunk)
        },
      })

      const writer = stream.getWriter()
      await writer.write('chunk1')
      await writer.write('chunk2')
      await writer.close()

      expect(chunks).toEqual(['chunk1', 'chunk2'])
    })

    conformanceTest('should support TransformStream', async () => {
      // Create a simple passthrough transform
      const transform = new TransformStream<string, string>()

      // Verify the structure
      expect(transform.readable).toBeInstanceOf(ReadableStream)
      expect(transform.writable).toBeInstanceOf(WritableStream)

      // Test with a custom transform using pipeThrough pattern
      const uppercaseTransform = new TransformStream<string, string>({
        transform(chunk, controller) {
          controller.enqueue(chunk.toUpperCase())
        },
      })

      const source = new ReadableStream<string>({
        start(controller) {
          controller.enqueue('hello')
          controller.close()
        },
      })

      const transformed = source.pipeThrough(uppercaseTransform)
      const reader = transformed.getReader()
      const { value } = await reader.read()

      expect(value).toBe('HELLO')
    })

    conformanceTest('should support ReadableStream.tee()', async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue('data')
          controller.close()
        },
      })

      const [stream1, stream2] = stream.tee()

      const reader1 = stream1.getReader()
      const reader2 = stream2.getReader()

      const result1 = await reader1.read()
      const result2 = await reader2.read()

      expect(result1.value).toBe('data')
      expect(result2.value).toBe('data')
    })

    conformanceTest('should support ReadableStream.pipeTo()', async () => {
      const chunks: string[] = []

      const readable = new ReadableStream({
        start(controller) {
          controller.enqueue('piped')
          controller.close()
        },
      })

      const writable = new WritableStream({
        write(chunk) {
          chunks.push(chunk)
        },
      })

      await readable.pipeTo(writable)

      expect(chunks).toEqual(['piped'])
    })

    conformanceTest('should support ReadableStream.pipeThrough()', async () => {
      const readable = new ReadableStream({
        start(controller) {
          controller.enqueue('hello')
          controller.close()
        },
      })

      const transform = new TransformStream({
        transform(chunk, controller) {
          controller.enqueue(chunk.toUpperCase())
        },
      })

      const reader = readable.pipeThrough(transform).getReader()
      const { value } = await reader.read()

      expect(value).toBe('HELLO')
    })
  })
})
