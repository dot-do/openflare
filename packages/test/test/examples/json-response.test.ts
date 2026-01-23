/**
 * JSON Response Examples Test
 *
 * Tests JSON handling patterns from official Cloudflare examples.
 * Covers parsing JSON requests, returning JSON responses, and
 * working with JSON APIs.
 *
 * Source: https://developers.cloudflare.com/workers/examples/return-json/
 * Source: https://developers.cloudflare.com/workers/examples/read-post/
 *
 * @module examples/json-response
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: JSON Response', () => {
  let adapter: MiniflareAdapter
  let miniflareAvailable: boolean

  beforeAll(async () => {
    miniflareAvailable = await MiniflareAdapter.isAvailable()
    if (miniflareAvailable) {
      adapter = new MiniflareAdapter({
        logLevel: 'none',
        compatibilityDate: '2024-01-01',
      })
      await adapter.initialize()
    }
  })

  afterAll(async () => {
    if (adapter) {
      await adapter.shutdown()
    }
  })

  /**
   * Example: Return JSON with Response.json()
   *
   * From: https://developers.cloudflare.com/workers/examples/return-json/
   *
   * Uses the native Response.json() static method for cleaner code.
   */
  const returnJsonWorker = `
export default {
  async fetch(request) {
    const data = {
      hello: "world",
      timestamp: Date.now(),
      nested: {
        array: [1, 2, 3],
        object: { key: "value" }
      }
    };
    return Response.json(data);
  },
};
`

  it('should return JSON using Response.json()', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(returnJsonWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')

    const json = await response.json() as {
      hello: string
      timestamp: number
      nested: { array: number[]; object: { key: string } }
    }

    expect(json.hello).toBe('world')
    expect(typeof json.timestamp).toBe('number')
    expect(json.nested.array).toEqual([1, 2, 3])
    expect(json.nested.object.key).toBe('value')
  })

  /**
   * Example: Manual JSON Response
   *
   * Creating JSON response manually with JSON.stringify().
   * Useful when you need custom headers or status codes.
   */
  const manualJsonWorker = `
export default {
  async fetch(request) {
    const data = {
      success: true,
      message: "Operation completed",
      code: 42
    };

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'X-Custom-Header': 'custom-value',
      },
    });
  },
};
`

  it('should return JSON with custom headers', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(manualJsonWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-custom-header')).toBe('custom-value')

    const json = await response.json() as { success: boolean; message: string; code: number }
    expect(json.success).toBe(true)
    expect(json.message).toBe('Operation completed')
    expect(json.code).toBe(42)
  })

  /**
   * Example: Parse JSON Request Body
   *
   * Parsing JSON from incoming POST requests.
   */
  const parseJsonRequestWorker = `
export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    try {
      const body = await request.json();

      // Echo back the received data with some processing
      return Response.json({
        received: body,
        processed: true,
        timestamp: Date.now(),
      });
    } catch (error) {
      return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    }
  },
};
`

  it('should parse JSON POST body', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const requestBody = { name: 'Test', value: 123, items: ['a', 'b', 'c'] }

    const response = await adapter.execute(parseJsonRequestWorker, {
      url: 'http://localhost:8787/',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    })

    expect(response.status).toBe(200)

    const json = await response.json() as {
      received: { name: string; value: number; items: string[] }
      processed: boolean
      timestamp: number
    }

    expect(json.received).toEqual(requestBody)
    expect(json.processed).toBe(true)
    expect(typeof json.timestamp).toBe('number')
  })

  it('should reject non-POST requests', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(parseJsonRequestWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(405)

    const json = await response.json() as { error: string }
    expect(json.error).toBe('Method not allowed')
  })

  /**
   * Example: JSON Error Responses
   *
   * Properly formatted JSON error responses for APIs.
   */
  const jsonErrorWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const errorCode = url.searchParams.get('error');

    if (errorCode === '404') {
      return Response.json(
        { error: 'Not Found', message: 'The requested resource does not exist' },
        { status: 404 }
      );
    }

    if (errorCode === '500') {
      return Response.json(
        { error: 'Internal Server Error', message: 'Something went wrong' },
        { status: 500 }
      );
    }

    return Response.json({ status: 'ok' });
  },
};
`

  it('should return JSON error responses with correct status codes', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test 404 error
    const response404 = await adapter.execute(jsonErrorWorker, {
      url: 'http://localhost:8787/?error=404',
      method: 'GET',
    })

    expect(response404.status).toBe(404)
    const json404 = await response404.json() as { error: string; message: string }
    expect(json404.error).toBe('Not Found')

    // Test 500 error
    const response500 = await adapter.execute(jsonErrorWorker, {
      url: 'http://localhost:8787/?error=500',
      method: 'GET',
    })

    expect(response500.status).toBe(500)
    const json500 = await response500.json() as { error: string; message: string }
    expect(json500.error).toBe('Internal Server Error')

    // Test success
    const responseOk = await adapter.execute(jsonErrorWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(responseOk.status).toBe(200)
    const jsonOk = await responseOk.json() as { status: string }
    expect(jsonOk.status).toBe('ok')
  })

  /**
   * Example: JSON Array Response
   *
   * Returning arrays of data (common for list endpoints).
   */
  const jsonArrayWorker = `
export default {
  async fetch(request) {
    const items = [
      { id: 1, name: 'First', active: true },
      { id: 2, name: 'Second', active: false },
      { id: 3, name: 'Third', active: true },
    ];

    return Response.json({
      items,
      count: items.length,
      page: 1,
      totalPages: 1,
    });
  },
};
`

  it('should return JSON array with metadata', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(jsonArrayWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const json = await response.json() as {
      items: Array<{ id: number; name: string; active: boolean }>
      count: number
      page: number
      totalPages: number
    }

    expect(json.items).toHaveLength(3)
    expect(json.count).toBe(3)
    expect(json.items[0].id).toBe(1)
    expect(json.items[1].active).toBe(false)
  })
})
