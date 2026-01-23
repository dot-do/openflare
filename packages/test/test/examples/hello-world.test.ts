/**
 * Hello World / Return JSON Example Test
 *
 * Tests the basic "Hello World" pattern from official Cloudflare examples.
 * This is the simplest Worker pattern - return a static response.
 *
 * Source: https://developers.cloudflare.com/workers/examples/return-json/
 *
 * @module examples/hello-world
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: Hello World / Return JSON', () => {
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
   * Example: Basic JSON Response
   *
   * From: https://developers.cloudflare.com/workers/examples/return-json/
   *
   * The simplest possible Worker that returns JSON data using Response.json().
   */
  const jsonResponseWorker = `
export default {
  async fetch(request) {
    const data = {
      hello: "world",
    };
    return Response.json(data);
  },
};
`

  it('should return JSON response with hello: world', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(jsonResponseWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const json = await response.json() as { hello: string }
    expect(json.hello).toBe('world')

    // Verify Content-Type header
    const contentType = response.headers.get('content-type')
    expect(contentType).toContain('application/json')
  })

  /**
   * Example: Return HTML String
   *
   * Returns a small HTML page directly from the Worker.
   */
  const htmlWorker = `
export default {
  async fetch(request) {
    const html = \`<!DOCTYPE html>
<html>
<head>
  <title>Hello from OpenFlare</title>
</head>
<body>
  <h1>Hello World!</h1>
  <p>This is served from a Cloudflare Worker on OpenFlare.</p>
</body>
</html>\`;

    return new Response(html, {
      headers: {
        'content-type': 'text/html;charset=UTF-8',
      },
    });
  },
};
`

  it('should return HTML page with correct content type', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(htmlWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const html = await response.text()
    expect(html).toContain('<h1>Hello World!</h1>')
    expect(html).toContain('OpenFlare')

    // Verify Content-Type header
    const contentType = response.headers.get('content-type')
    expect(contentType).toContain('text/html')
  })

  /**
   * Example: Text Response
   *
   * Simple text response - the most basic possible Worker.
   */
  const textWorker = `
export default {
  async fetch(request) {
    return new Response('Hello World!', {
      headers: { 'content-type': 'text/plain' },
    });
  },
};
`

  it('should return plain text response', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(textWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toBe('Hello World!')

    const contentType = response.headers.get('content-type')
    expect(contentType).toContain('text/plain')
  })

  /**
   * Example: Status Code Response
   *
   * Returns various HTTP status codes.
   */
  const statusCodeWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const statusParam = url.searchParams.get('status');
    const status = statusParam ? parseInt(statusParam, 10) : 200;

    return new Response(\`Status: \${status}\`, { status });
  },
};
`

  it('should return custom status codes', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test 200 (default)
    const response200 = await adapter.execute(statusCodeWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })
    expect(response200.status).toBe(200)

    // Test 404
    const response404 = await adapter.execute(statusCodeWorker, {
      url: 'http://localhost:8787/?status=404',
      method: 'GET',
    })
    expect(response404.status).toBe(404)

    // Test 201
    const response201 = await adapter.execute(statusCodeWorker, {
      url: 'http://localhost:8787/?status=201',
      method: 'GET',
    })
    expect(response201.status).toBe(201)
  })
})
