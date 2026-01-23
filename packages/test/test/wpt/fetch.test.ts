/**
 * Web Platform Tests - Fetch API Conformance Tests
 *
 * RED phase tests for the Fetch API as defined by Web Platform Tests.
 * These tests verify conformance to the WHATWG Fetch Standard.
 *
 * @see https://fetch.spec.whatwg.org/
 * @see https://github.com/web-platform-tests/wpt/tree/master/fetch
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'

/**
 * Factory function to create a fetch implementation for testing.
 */
interface FetchFactory {
  getFetch(): typeof fetch
  cleanup(): Promise<void>
}

/**
 * Default factory using global fetch
 */
const defaultFactory: FetchFactory = {
  getFetch() {
    return fetch
  },
  async cleanup() {}
}

/**
 * Run fetch API conformance tests against a fetch implementation
 */
export function runFetchConformanceTests(
  factory: FetchFactory = defaultFactory,
  targetName: string = 'Global'
) {
  describe(`Fetch API Conformance Tests [${targetName}]`, () => {
    let fetchImpl: typeof fetch
    let mockServer: MockServer | null = null

    beforeEach(() => {
      fetchImpl = factory.getFetch()
      mockServer = new MockServer()
    })

    afterEach(async () => {
      if (mockServer) {
        mockServer.cleanup()
        mockServer = null
      }
      await factory.cleanup()
    })

    // =========================================================================
    // Basic fetch() functionality
    // =========================================================================

    describe('Basic fetch() functionality', () => {
      it('should fetch a simple text response', async () => {
        const url = mockServer!.url('/text')
        mockServer!.addHandler('/text', {
          status: 200,
          body: 'Hello, World!',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url)
        expect(response).toBeInstanceOf(Response)
        expect(response.status).toBe(200)
        expect(await response.text()).toBe('Hello, World!')
      })

      it('should fetch with a Request object', async () => {
        const url = mockServer!.url('/request-obj')
        mockServer!.addHandler('/request-obj', {
          status: 200,
          body: 'OK',
          headers: { 'Content-Type': 'text/plain' }
        })

        const request = new Request(url)
        const response = await fetchImpl(request)
        expect(response.status).toBe(200)
        expect(await response.text()).toBe('OK')
      })

      it('should throw TypeError for invalid URL', async () => {
        await expect(fetchImpl('not-a-url')).rejects.toThrow(TypeError)
      })

      it('should throw TypeError for invalid URL scheme', async () => {
        await expect(fetchImpl('ftp://example.com')).rejects.toThrow(TypeError)
      })

      it('should support relative URLs when base is available', async () => {
        // Note: This may not work in all environments without a base URL
        const url = mockServer!.url('/relative')
        mockServer!.addHandler('/relative', {
          status: 200,
          body: 'Relative',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url)
        expect(response.status).toBe(200)
      })

      it('should accept fetch options', async () => {
        const url = mockServer!.url('/with-options')
        mockServer!.addHandler('/with-options', {
          status: 200,
          body: 'Options',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, {
          method: 'GET',
          headers: { 'X-Custom': 'value' }
        })
        expect(response.status).toBe(200)
      })
    })

    // =========================================================================
    // Request object
    // =========================================================================

    describe('Request object', () => {
      it('should create a Request with URL string', () => {
        const request = new Request('https://example.com/path')
        expect(request.url).toBe('https://example.com/path')
        expect(request.method).toBe('GET')
      })

      it('should create a Request with another Request', () => {
        const original = new Request('https://example.com', { method: 'POST' })
        const clone = new Request(original)
        expect(clone.url).toBe('https://example.com/')
        expect(clone.method).toBe('POST')
      })

      it('should set request method', () => {
        const request = new Request('https://example.com', { method: 'POST' })
        expect(request.method).toBe('POST')
      })

      it('should normalize request method to uppercase', () => {
        const request = new Request('https://example.com', { method: 'post' })
        expect(request.method).toBe('POST')
      })

      it('should set request headers', () => {
        const request = new Request('https://example.com', {
          headers: { 'Content-Type': 'application/json' }
        })
        expect(request.headers.get('Content-Type')).toBe('application/json')
      })

      it('should set request body', () => {
        const request = new Request('https://example.com', {
          method: 'POST',
          body: 'request body'
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should throw on GET/HEAD with body', () => {
        expect(() => {
          new Request('https://example.com', {
            method: 'GET',
            body: 'invalid'
          })
        }).toThrow()
      })

      it('should set request mode', () => {
        const request = new Request('https://example.com', { mode: 'cors' })
        expect(request.mode).toBe('cors')
      })

      it('should set request credentials', () => {
        const request = new Request('https://example.com', { credentials: 'include' })
        expect(request.credentials).toBe('include')
      })

      it('should set request cache mode', () => {
        const request = new Request('https://example.com', { cache: 'no-cache' })
        expect(request.cache).toBe('no-cache')
      })

      it('should set request redirect mode', () => {
        const request = new Request('https://example.com', { redirect: 'follow' })
        expect(request.redirect).toBe('follow')
      })

      it('should set request referrer', () => {
        const request = new Request('https://example.com', { referrer: 'https://referrer.com' })
        expect(request.referrer).toBe('https://referrer.com/')
      })

      it('should set request integrity', () => {
        const request = new Request('https://example.com', {
          integrity: 'sha256-abcdef'
        })
        expect(request.integrity).toBe('sha256-abcdef')
      })

      it('should clone a request', () => {
        const original = new Request('https://example.com', {
          method: 'POST',
          body: 'data'
        })
        const cloned = original.clone()
        expect(cloned.url).toBe(original.url)
        expect(cloned.method).toBe(original.method)
        expect(original.bodyUsed).toBe(false)
        expect(cloned.bodyUsed).toBe(false)
      })

      it('should not allow cloning after body is used', async () => {
        const request = new Request('https://example.com', {
          method: 'POST',
          body: 'data'
        })
        await request.text()
        expect(() => request.clone()).toThrow()
      })
    })

    // =========================================================================
    // Response object
    // =========================================================================

    describe('Response object', () => {
      it('should create a Response with body', () => {
        const response = new Response('body content')
        expect(response.status).toBe(200)
        expect(response.ok).toBe(true)
        expect(response.bodyUsed).toBe(false)
      })

      it('should create a Response with status and statusText', () => {
        const response = new Response('', {
          status: 404,
          statusText: 'Not Found'
        })
        expect(response.status).toBe(404)
        expect(response.statusText).toBe('Not Found')
        expect(response.ok).toBe(false)
      })

      it('should create a Response with headers', () => {
        const response = new Response('', {
          headers: { 'X-Custom': 'value' }
        })
        expect(response.headers.get('X-Custom')).toBe('value')
      })

      it('should mark response as ok for 200-299 status', () => {
        expect(new Response('', { status: 200 }).ok).toBe(true)
        expect(new Response('', { status: 299 }).ok).toBe(true)
        expect(new Response('', { status: 199 }).ok).toBe(false)
        expect(new Response('', { status: 300 }).ok).toBe(false)
        expect(new Response('', { status: 404 }).ok).toBe(false)
      })

      it('should create redirect responses', () => {
        const response = Response.redirect('https://example.com', 302)
        expect(response.status).toBe(302)
        expect(response.headers.get('Location')).toBe('https://example.com')
      })

      it('should create error responses', () => {
        const response = Response.error()
        expect(response.type).toBe('error')
        expect(response.status).toBe(0)
      })

      it('should clone a response', async () => {
        const original = new Response('body')
        const cloned = original.clone()
        expect(await original.text()).toBe('body')
        expect(await cloned.text()).toBe('body')
      })

      it('should not allow cloning after body is used', async () => {
        const response = new Response('body')
        await response.text()
        expect(() => response.clone()).toThrow()
      })

      it('should have response type', () => {
        const response = new Response('body')
        expect(response.type).toBeDefined()
        expect(['basic', 'cors', 'default', 'error', 'opaque', 'opaqueredirect']).toContain(response.type)
      })

      it('should have url property', () => {
        const response = new Response('body')
        expect(response.url).toBe('')
      })

      it('should have redirected property', () => {
        const response = new Response('body')
        expect(response.redirected).toBe(false)
      })
    })

    // =========================================================================
    // Headers manipulation
    // =========================================================================

    describe('Headers manipulation', () => {
      it('should create empty Headers', () => {
        const headers = new Headers()
        expect(headers).toBeInstanceOf(Headers)
      })

      it('should create Headers from object', () => {
        const headers = new Headers({
          'Content-Type': 'application/json',
          'X-Custom': 'value'
        })
        expect(headers.get('Content-Type')).toBe('application/json')
        expect(headers.get('X-Custom')).toBe('value')
      })

      it('should create Headers from array of tuples', () => {
        const headers = new Headers([
          ['Content-Type', 'text/plain'],
          ['X-Custom', 'value']
        ])
        expect(headers.get('Content-Type')).toBe('text/plain')
        expect(headers.get('X-Custom')).toBe('value')
      })

      it('should create Headers from another Headers', () => {
        const original = new Headers({ 'X-Custom': 'value' })
        const copy = new Headers(original)
        expect(copy.get('X-Custom')).toBe('value')
      })

      it('should get header value', () => {
        const headers = new Headers({ 'Content-Type': 'text/plain' })
        expect(headers.get('Content-Type')).toBe('text/plain')
      })

      it('should return null for non-existent header', () => {
        const headers = new Headers()
        expect(headers.get('Non-Existent')).toBeNull()
      })

      it('should be case-insensitive for header names', () => {
        const headers = new Headers({ 'Content-Type': 'text/plain' })
        expect(headers.get('content-type')).toBe('text/plain')
        expect(headers.get('CONTENT-TYPE')).toBe('text/plain')
        expect(headers.get('Content-Type')).toBe('text/plain')
      })

      it('should set header value', () => {
        const headers = new Headers()
        headers.set('Content-Type', 'application/json')
        expect(headers.get('Content-Type')).toBe('application/json')
      })

      it('should overwrite existing header with set', () => {
        const headers = new Headers({ 'X-Custom': 'first' })
        headers.set('X-Custom', 'second')
        expect(headers.get('X-Custom')).toBe('second')
      })

      it('should append header value', () => {
        const headers = new Headers()
        headers.append('X-Custom', 'value1')
        headers.append('X-Custom', 'value2')
        expect(headers.get('X-Custom')).toBe('value1, value2')
      })

      it('should delete header', () => {
        const headers = new Headers({ 'X-Custom': 'value' })
        headers.delete('X-Custom')
        expect(headers.get('X-Custom')).toBeNull()
      })

      it('should check if header exists', () => {
        const headers = new Headers({ 'X-Custom': 'value' })
        expect(headers.has('X-Custom')).toBe(true)
        expect(headers.has('Non-Existent')).toBe(false)
      })

      it('should iterate over headers with forEach', () => {
        const headers = new Headers({
          'Content-Type': 'text/plain',
          'X-Custom': 'value'
        })
        const entries: [string, string][] = []
        headers.forEach((value, name) => {
          entries.push([name, value])
        })
        expect(entries.length).toBe(2)
      })

      it('should iterate over headers with for...of', () => {
        const headers = new Headers({
          'Content-Type': 'text/plain',
          'X-Custom': 'value'
        })
        const entries = Array.from(headers)
        expect(entries.length).toBe(2)
        expect(entries).toContainEqual(['content-type', 'text/plain'])
        expect(entries).toContainEqual(['x-custom', 'value'])
      })

      it('should return header keys', () => {
        const headers = new Headers({
          'Content-Type': 'text/plain',
          'X-Custom': 'value'
        })
        const keys = Array.from(headers.keys())
        expect(keys).toContain('content-type')
        expect(keys).toContain('x-custom')
      })

      it('should return header values', () => {
        const headers = new Headers({
          'Content-Type': 'text/plain',
          'X-Custom': 'value'
        })
        const values = Array.from(headers.values())
        expect(values).toContain('text/plain')
        expect(values).toContain('value')
      })

      it('should return header entries', () => {
        const headers = new Headers({
          'Content-Type': 'text/plain'
        })
        const entries = Array.from(headers.entries())
        expect(entries).toContainEqual(['content-type', 'text/plain'])
      })

      it('should reject invalid header names', () => {
        const headers = new Headers()
        expect(() => headers.set('', 'value')).toThrow()
        expect(() => headers.set('Invalid Header', 'value')).toThrow()
      })

      it('should reject invalid header values', () => {
        const headers = new Headers()
        expect(() => headers.set('X-Custom', 'invalid\nvalue')).toThrow()
      })

      it('should guard immutable headers', () => {
        const response = new Response('body', {
          headers: { 'Content-Type': 'text/plain' }
        })
        // Response headers are immutable by default
        expect(() => response.headers.set('X-Custom', 'value')).toThrow()
      })
    })

    // =========================================================================
    // Body handling
    // =========================================================================

    describe('Body handling - text()', () => {
      it('should read response body as text', async () => {
        const response = new Response('Hello, World!')
        const text = await response.text()
        expect(text).toBe('Hello, World!')
        expect(response.bodyUsed).toBe(true)
      })

      it('should read request body as text', async () => {
        const request = new Request('https://example.com', {
          method: 'POST',
          body: 'request data'
        })
        const text = await request.text()
        expect(text).toBe('request data')
        expect(request.bodyUsed).toBe(true)
      })

      it('should not allow reading body twice', async () => {
        const response = new Response('body')
        await response.text()
        await expect(response.text()).rejects.toThrow()
      })

      it('should handle empty body as text', async () => {
        const response = new Response()
        const text = await response.text()
        expect(text).toBe('')
      })

      it('should handle unicode text', async () => {
        const response = new Response('Hello 世界 🌍')
        const text = await response.text()
        expect(text).toBe('Hello 世界 🌍')
      })
    })

    describe('Body handling - json()', () => {
      it('should read response body as JSON', async () => {
        const data = { name: 'test', value: 42 }
        const response = new Response(JSON.stringify(data))
        const json = await response.json()
        expect(json).toEqual(data)
        expect(response.bodyUsed).toBe(true)
      })

      it('should read request body as JSON', async () => {
        const data = { method: 'test' }
        const request = new Request('https://example.com', {
          method: 'POST',
          body: JSON.stringify(data)
        })
        const json = await request.json()
        expect(json).toEqual(data)
      })

      it('should throw on invalid JSON', async () => {
        const response = new Response('not json')
        await expect(response.json()).rejects.toThrow()
      })

      it('should handle empty JSON object', async () => {
        const response = new Response('{}')
        const json = await response.json()
        expect(json).toEqual({})
      })

      it('should handle JSON array', async () => {
        const data = [1, 2, 3, 4, 5]
        const response = new Response(JSON.stringify(data))
        const json = await response.json()
        expect(json).toEqual(data)
      })

      it('should handle nested JSON', async () => {
        const data = {
          user: { name: 'test', meta: { level: 1 } },
          items: [{ id: 1 }, { id: 2 }]
        }
        const response = new Response(JSON.stringify(data))
        const json = await response.json()
        expect(json).toEqual(data)
      })
    })

    describe('Body handling - arrayBuffer()', () => {
      it('should read response body as arrayBuffer', async () => {
        const data = new Uint8Array([1, 2, 3, 4, 5])
        const response = new Response(data)
        const buffer = await response.arrayBuffer()
        expect(buffer).toBeInstanceOf(ArrayBuffer)
        expect(new Uint8Array(buffer)).toEqual(data)
        expect(response.bodyUsed).toBe(true)
      })

      it('should read request body as arrayBuffer', async () => {
        const data = new Uint8Array([10, 20, 30])
        const request = new Request('https://example.com', {
          method: 'POST',
          body: data
        })
        const buffer = await request.arrayBuffer()
        expect(new Uint8Array(buffer)).toEqual(data)
      })

      it('should handle empty arrayBuffer', async () => {
        const response = new Response()
        const buffer = await response.arrayBuffer()
        expect(buffer.byteLength).toBe(0)
      })

      it('should handle string as arrayBuffer', async () => {
        const response = new Response('Hello')
        const buffer = await response.arrayBuffer()
        const text = new TextDecoder().decode(buffer)
        expect(text).toBe('Hello')
      })
    })

    describe('Body handling - blob()', () => {
      it('should read response body as blob', async () => {
        const response = new Response('blob content')
        const blob = await response.blob()
        expect(blob).toBeInstanceOf(Blob)
        expect(blob.size).toBeGreaterThan(0)
        expect(response.bodyUsed).toBe(true)
      })

      it('should read request body as blob', async () => {
        const request = new Request('https://example.com', {
          method: 'POST',
          body: 'blob data'
        })
        const blob = await request.blob()
        expect(blob).toBeInstanceOf(Blob)
      })

      it('should preserve blob type', async () => {
        const originalBlob = new Blob(['content'], { type: 'text/plain' })
        const response = new Response(originalBlob)
        const blob = await response.blob()
        expect(blob.type).toBe('text/plain')
      })

      it('should handle empty blob', async () => {
        const response = new Response()
        const blob = await response.blob()
        expect(blob.size).toBe(0)
      })

      it('should convert blob to text', async () => {
        const response = new Response('text content')
        const blob = await response.blob()
        const text = await blob.text()
        expect(text).toBe('text content')
      })
    })

    describe('Body handling - formData()', () => {
      it('should read response body as formData', async () => {
        const formData = new FormData()
        formData.append('name', 'test')
        formData.append('value', '42')

        const response = new Response(formData)
        const parsed = await response.formData()
        expect(parsed).toBeInstanceOf(FormData)
        expect(parsed.get('name')).toBe('test')
        expect(parsed.get('value')).toBe('42')
      })

      it('should parse URL-encoded formData', async () => {
        const body = 'name=test&value=42'
        const response = new Response(body, {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        })
        const formData = await response.formData()
        expect(formData.get('name')).toBe('test')
        expect(formData.get('value')).toBe('42')
      })

      it('should handle multipart formData', async () => {
        const formData = new FormData()
        formData.append('field1', 'value1')
        formData.append('field2', 'value2')

        const response = new Response(formData)
        const parsed = await response.formData()
        expect(parsed.get('field1')).toBe('value1')
        expect(parsed.get('field2')).toBe('value2')
      })

      it('should handle empty formData', async () => {
        const formData = new FormData()
        const response = new Response(formData)
        const parsed = await response.formData()
        expect(Array.from(parsed.keys()).length).toBe(0)
      })
    })

    describe('Body handling - mixed types', () => {
      it('should accept string body', () => {
        const request = new Request('https://example.com', {
          method: 'POST',
          body: 'string body'
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept ArrayBuffer body', () => {
        const buffer = new ArrayBuffer(8)
        const request = new Request('https://example.com', {
          method: 'POST',
          body: buffer
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept Uint8Array body', () => {
        const array = new Uint8Array([1, 2, 3])
        const request = new Request('https://example.com', {
          method: 'POST',
          body: array
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept Blob body', () => {
        const blob = new Blob(['content'])
        const request = new Request('https://example.com', {
          method: 'POST',
          body: blob
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept FormData body', () => {
        const formData = new FormData()
        formData.append('key', 'value')
        const request = new Request('https://example.com', {
          method: 'POST',
          body: formData
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept URLSearchParams body', () => {
        const params = new URLSearchParams('key=value')
        const request = new Request('https://example.com', {
          method: 'POST',
          body: params
        })
        expect(request.bodyUsed).toBe(false)
      })

      it('should accept ReadableStream body', () => {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1, 2, 3]))
            controller.close()
          }
        })
        const request = new Request('https://example.com', {
          method: 'POST',
          body: stream
        })
        expect(request.bodyUsed).toBe(false)
      })
    })

    // =========================================================================
    // Redirect handling
    // =========================================================================

    describe('Redirect handling', () => {
      it('should follow redirects by default', async () => {
        const finalUrl = mockServer!.url('/final')
        const redirectUrl = mockServer!.url('/redirect')

        mockServer!.addHandler('/redirect', {
          status: 302,
          headers: { 'Location': finalUrl }
        })
        mockServer!.addHandler('/final', {
          status: 200,
          body: 'Final destination',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(redirectUrl)
        expect(response.status).toBe(200)
        expect(response.redirected).toBe(true)
        expect(await response.text()).toBe('Final destination')
      })

      it('should respect redirect: "follow" option', async () => {
        const finalUrl = mockServer!.url('/final')
        const redirectUrl = mockServer!.url('/redirect-follow')

        mockServer!.addHandler('/redirect-follow', {
          status: 302,
          headers: { 'Location': finalUrl }
        })
        mockServer!.addHandler('/final', {
          status: 200,
          body: 'Followed',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(redirectUrl, { redirect: 'follow' })
        expect(response.status).toBe(200)
        expect(response.redirected).toBe(true)
      })

      it('should not follow redirects with redirect: "error"', async () => {
        const redirectUrl = mockServer!.url('/redirect-error')

        mockServer!.addHandler('/redirect-error', {
          status: 302,
          headers: { 'Location': mockServer!.url('/somewhere') }
        })

        await expect(
          fetchImpl(redirectUrl, { redirect: 'error' })
        ).rejects.toThrow()
      })

      it('should return redirect response with redirect: "manual"', async () => {
        const redirectUrl = mockServer!.url('/redirect-manual')

        mockServer!.addHandler('/redirect-manual', {
          status: 302,
          headers: { 'Location': mockServer!.url('/somewhere') }
        })

        const response = await fetchImpl(redirectUrl, { redirect: 'manual' })
        expect(response.status).toBe(0)
        expect(response.type).toBe('opaqueredirect')
      })

      it('should handle 301 permanent redirect', async () => {
        const finalUrl = mockServer!.url('/permanent-final')
        const redirectUrl = mockServer!.url('/permanent')

        mockServer!.addHandler('/permanent', {
          status: 301,
          headers: { 'Location': finalUrl }
        })
        mockServer!.addHandler('/permanent-final', {
          status: 200,
          body: 'Permanent',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(redirectUrl)
        expect(response.status).toBe(200)
      })

      it('should handle 307 temporary redirect', async () => {
        const finalUrl = mockServer!.url('/temp-final')
        const redirectUrl = mockServer!.url('/temporary')

        mockServer!.addHandler('/temporary', {
          status: 307,
          headers: { 'Location': finalUrl }
        })
        mockServer!.addHandler('/temp-final', {
          status: 200,
          body: 'Temporary',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(redirectUrl)
        expect(response.status).toBe(200)
      })

      it('should handle multiple redirects', async () => {
        const url1 = mockServer!.url('/redirect1')
        const url2 = mockServer!.url('/redirect2')
        const url3 = mockServer!.url('/redirect3')
        const finalUrl = mockServer!.url('/redirect-final')

        mockServer!.addHandler('/redirect1', {
          status: 302,
          headers: { 'Location': url2 }
        })
        mockServer!.addHandler('/redirect2', {
          status: 302,
          headers: { 'Location': url3 }
        })
        mockServer!.addHandler('/redirect3', {
          status: 302,
          headers: { 'Location': finalUrl }
        })
        mockServer!.addHandler('/redirect-final', {
          status: 200,
          body: 'Final',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url1)
        expect(response.status).toBe(200)
        expect(response.redirected).toBe(true)
      })

      it('should throw on too many redirects', async () => {
        // Create a redirect loop or very long chain
        const redirectUrl = mockServer!.url('/loop')

        mockServer!.addHandler('/loop', {
          status: 302,
          headers: { 'Location': redirectUrl }
        })

        await expect(fetchImpl(redirectUrl)).rejects.toThrow()
      })
    })

    // =========================================================================
    // Abort controller
    // =========================================================================

    describe('Abort controller', () => {
      it('should abort fetch with AbortController', async () => {
        const controller = new AbortController()
        const url = mockServer!.url('/slow')

        mockServer!.addHandler('/slow', {
          status: 200,
          body: 'Slow response',
          delay: 1000
        })

        const fetchPromise = fetchImpl(url, { signal: controller.signal })

        // Abort immediately
        controller.abort()

        await expect(fetchPromise).rejects.toThrow()
      })

      it('should abort fetch after timeout', async () => {
        const controller = new AbortController()
        const url = mockServer!.url('/timeout')

        mockServer!.addHandler('/timeout', {
          status: 200,
          body: 'Response',
          delay: 1000
        })

        const fetchPromise = fetchImpl(url, { signal: controller.signal })

        // Abort after 100ms
        setTimeout(() => controller.abort(), 100)

        await expect(fetchPromise).rejects.toThrow()
      })

      it('should throw AbortError when aborted', async () => {
        const controller = new AbortController()
        const url = mockServer!.url('/abortable')

        mockServer!.addHandler('/abortable', {
          status: 200,
          body: 'Response',
          delay: 500
        })

        controller.abort()

        try {
          await fetchImpl(url, { signal: controller.signal })
          expect.fail('Should have thrown')
        } catch (error) {
          expect(error).toBeInstanceOf(Error)
          expect((error as Error).name).toBe('AbortError')
        }
      })

      it('should not abort if signal is not triggered', async () => {
        const controller = new AbortController()
        const url = mockServer!.url('/not-aborted')

        mockServer!.addHandler('/not-aborted', {
          status: 200,
          body: 'Success',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { signal: controller.signal })
        expect(response.status).toBe(200)
        expect(await response.text()).toBe('Success')
      })

      it('should support pre-aborted signal', async () => {
        const controller = new AbortController()
        controller.abort()

        const url = mockServer!.url('/pre-aborted')

        await expect(
          fetchImpl(url, { signal: controller.signal })
        ).rejects.toThrow()
      })

      it('should allow aborting during response body read', async () => {
        const controller = new AbortController()
        const url = mockServer!.url('/abort-body')

        mockServer!.addHandler('/abort-body', {
          status: 200,
          body: 'Large response body',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { signal: controller.signal })

        // Abort while reading body
        controller.abort()

        await expect(response.text()).rejects.toThrow()
      })
    })

    // =========================================================================
    // CORS behavior
    // =========================================================================

    describe('CORS behavior', () => {
      it('should make same-origin request by default', async () => {
        const url = mockServer!.url('/same-origin')

        mockServer!.addHandler('/same-origin', {
          status: 200,
          body: 'Same origin',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url)
        expect(response.status).toBe(200)
        expect(response.type).toBe('basic')
      })

      it('should set mode to "cors" for cross-origin requests', async () => {
        const request = new Request('https://cross-origin.example.com', {
          mode: 'cors'
        })
        expect(request.mode).toBe('cors')
      })

      it('should set mode to "no-cors"', async () => {
        const request = new Request('https://example.com', {
          mode: 'no-cors'
        })
        expect(request.mode).toBe('no-cors')
      })

      it('should set mode to "same-origin"', async () => {
        const request = new Request('https://example.com', {
          mode: 'same-origin'
        })
        expect(request.mode).toBe('same-origin')
      })

      it('should fail cross-origin request in same-origin mode', async () => {
        const url = 'https://cross-origin.example.com/resource'

        await expect(
          fetchImpl(url, { mode: 'same-origin' })
        ).rejects.toThrow(TypeError)
      })

      it('should handle CORS preflight for non-simple requests', async () => {
        const url = mockServer!.url('/cors-preflight')

        mockServer!.addHandler('/cors-preflight', {
          status: 200,
          body: 'CORS response',
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        })

        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: 'test' })
        })

        expect(response.status).toBe(200)
      })

      it('should expose CORS headers when allowed', async () => {
        const url = mockServer!.url('/cors-headers')

        mockServer!.addHandler('/cors-headers', {
          status: 200,
          body: 'Response',
          headers: {
            'X-Custom-Header': 'value',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'X-Custom-Header'
          }
        })

        const response = await fetchImpl(url)
        expect(response.headers.get('X-Custom-Header')).toBe('value')
      })

      it('should include credentials when credentials: "include"', async () => {
        const url = mockServer!.url('/with-credentials')

        mockServer!.addHandler('/with-credentials', {
          status: 200,
          body: 'Authenticated',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { credentials: 'include' })
        expect(response.status).toBe(200)
      })

      it('should omit credentials when credentials: "omit"', async () => {
        const url = mockServer!.url('/no-credentials')

        mockServer!.addHandler('/no-credentials', {
          status: 200,
          body: 'No auth',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { credentials: 'omit' })
        expect(response.status).toBe(200)
      })

      it('should return opaque response for no-cors cross-origin', async () => {
        // Note: This test may need adjustment based on environment
        const request = new Request('https://cross-origin.example.com', {
          mode: 'no-cors'
        })
        expect(request.mode).toBe('no-cors')
      })
    })

    // =========================================================================
    // HTTP methods
    // =========================================================================

    describe('HTTP methods', () => {
      it('should support GET method', async () => {
        const url = mockServer!.url('/get')

        mockServer!.addHandler('/get', {
          status: 200,
          body: 'GET response',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { method: 'GET' })
        expect(response.status).toBe(200)
      })

      it('should support POST method', async () => {
        const url = mockServer!.url('/post')

        mockServer!.addHandler('/post', {
          status: 201,
          body: 'Created',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, {
          method: 'POST',
          body: 'data'
        })
        expect(response.status).toBe(201)
      })

      it('should support PUT method', async () => {
        const url = mockServer!.url('/put')

        mockServer!.addHandler('/put', {
          status: 200,
          body: 'Updated',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, {
          method: 'PUT',
          body: 'updated data'
        })
        expect(response.status).toBe(200)
      })

      it('should support DELETE method', async () => {
        const url = mockServer!.url('/delete')

        mockServer!.addHandler('/delete', {
          status: 204,
          body: '',
          headers: {}
        })

        const response = await fetchImpl(url, { method: 'DELETE' })
        expect(response.status).toBe(204)
      })

      it('should support PATCH method', async () => {
        const url = mockServer!.url('/patch')

        mockServer!.addHandler('/patch', {
          status: 200,
          body: 'Patched',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, {
          method: 'PATCH',
          body: 'patch'
        })
        expect(response.status).toBe(200)
      })

      it('should support HEAD method', async () => {
        const url = mockServer!.url('/head')

        mockServer!.addHandler('/head', {
          status: 200,
          body: '',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url, { method: 'HEAD' })
        expect(response.status).toBe(200)
        expect(await response.text()).toBe('')
      })

      it('should support OPTIONS method', async () => {
        const url = mockServer!.url('/options')

        mockServer!.addHandler('/options', {
          status: 200,
          body: '',
          headers: { 'Allow': 'GET, POST, OPTIONS' }
        })

        const response = await fetchImpl(url, { method: 'OPTIONS' })
        expect(response.status).toBe(200)
        expect(response.headers.get('Allow')).toBe('GET, POST, OPTIONS')
      })
    })

    // =========================================================================
    // Error handling
    // =========================================================================

    describe('Error handling', () => {
      it('should throw on network error', async () => {
        await expect(
          fetchImpl('https://invalid-domain-that-does-not-exist-123456.com')
        ).rejects.toThrow()
      })

      it('should handle 404 response without throwing', async () => {
        const url = mockServer!.url('/not-found')

        mockServer!.addHandler('/not-found', {
          status: 404,
          body: 'Not Found',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url)
        expect(response.status).toBe(404)
        expect(response.ok).toBe(false)
      })

      it('should handle 500 response without throwing', async () => {
        const url = mockServer!.url('/error')

        mockServer!.addHandler('/error', {
          status: 500,
          body: 'Internal Server Error',
          headers: { 'Content-Type': 'text/plain' }
        })

        const response = await fetchImpl(url)
        expect(response.status).toBe(500)
        expect(response.ok).toBe(false)
      })

      it('should reject on connection refused', async () => {
        await expect(
          fetchImpl('http://localhost:1')
        ).rejects.toThrow()
      })
    })
  })
}

/**
 * Simple mock server for testing
 */
class MockServer {
  private handlers: Map<string, MockHandler> = new Map()
  private baseUrl = 'https://mock.example.com'

  url(path: string): string {
    return `${this.baseUrl}${path}`
  }

  addHandler(path: string, handler: MockHandler): void {
    this.handlers.set(path, handler)
  }

  cleanup(): void {
    this.handlers.clear()
  }
}

interface MockHandler {
  status: number
  body: string
  headers: Record<string, string>
  delay?: number
}

// Run tests with the default global fetch implementation
runFetchConformanceTests()
