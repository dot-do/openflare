/**
 * Fetch HTML Examples Test
 *
 * Tests fetching and transforming HTML content from external sources.
 * These patterns are common for proxying, caching, and transforming content.
 *
 * Source: https://developers.cloudflare.com/workers/examples/fetch-html/
 *
 * Note: Some tests use internal responses instead of actual fetch calls
 * to avoid network dependencies in tests.
 *
 * @module examples/fetch-html
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: Fetch HTML', () => {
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
   * Example: Simulated Fetch HTML
   *
   * Since we cannot actually fetch external URLs in tests,
   * this simulates the pattern of fetching and returning HTML.
   */
  const simulatedFetchWorker = `
export default {
  async fetch(request) {
    // In a real scenario, this would be:
    // const remote = "https://example.com";
    // return await fetch(remote, request);

    // For testing, we simulate a fetched HTML response
    const fetchedHtml = \`<!DOCTYPE html>
<html>
<head>
  <title>Fetched Page</title>
</head>
<body>
  <h1>Remote Content</h1>
  <p>This simulates content fetched from a remote server.</p>
</body>
</html>\`;

    return new Response(fetchedHtml, {
      headers: {
        'Content-Type': 'text/html;charset=UTF-8',
      },
    });
  },
};
`

  it('should return fetched HTML content', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(simulatedFetchWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')

    const html = await response.text()
    expect(html).toContain('<title>Fetched Page</title>')
    expect(html).toContain('Remote Content')
  })

  /**
   * Example: Transform HTML Content
   *
   * Fetch HTML and transform it before returning.
   */
  const transformHtmlWorker = `
export default {
  async fetch(request) {
    // Simulate fetched HTML
    const originalHtml = \`<!DOCTYPE html>
<html>
<head>
  <title>Original Title</title>
</head>
<body>
  <h1>Original Heading</h1>
  <p>Original paragraph content.</p>
</body>
</html>\`;

    // Transform the HTML
    let transformedHtml = originalHtml
      .replace('<title>Original Title</title>', '<title>Transformed by OpenFlare</title>')
      .replace('<h1>Original Heading</h1>', '<h1>Modified by Worker</h1>');

    // Add custom script at the end
    transformedHtml = transformedHtml.replace(
      '</body>',
      '<script>console.log("Injected")</script></body>'
    );

    return new Response(transformedHtml, {
      headers: {
        'Content-Type': 'text/html;charset=UTF-8',
        'X-Transformed': 'true',
      },
    });
  },
};
`

  it('should transform HTML content', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(transformHtmlWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-transformed')).toBe('true')

    const html = await response.text()
    expect(html).toContain('<title>Transformed by OpenFlare</title>')
    expect(html).toContain('<h1>Modified by Worker</h1>')
    expect(html).toContain('console.log("Injected")')
    expect(html).not.toContain('Original Title')
    expect(html).not.toContain('Original Heading')
  })

  /**
   * Example: Route-based Proxy
   *
   * Proxy requests to different backends based on URL path.
   */
  const routeBasedProxyWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Route configuration
    const routes = {
      '/api': { content: '{"source": "api-backend"}', type: 'application/json' },
      '/blog': { content: '<h1>Blog Backend</h1>', type: 'text/html' },
      '/docs': { content: '<h1>Docs Backend</h1>', type: 'text/html' },
    };

    // Find matching route
    for (const [path, config] of Object.entries(routes)) {
      if (url.pathname.startsWith(path)) {
        return new Response(config.content, {
          headers: {
            'Content-Type': config.type,
            'X-Proxied-To': path,
          },
        });
      }
    }

    // Default response
    return new Response('<h1>Main Site</h1>', {
      headers: {
        'Content-Type': 'text/html',
      },
    });
  },
};
`

  it('should route requests to different backends', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test /api route
    const apiResponse = await adapter.execute(routeBasedProxyWorker, {
      url: 'http://localhost:8787/api/users',
      method: 'GET',
    })

    expect(apiResponse.status).toBe(200)
    expect(apiResponse.headers.get('content-type')).toContain('application/json')
    expect(apiResponse.headers.get('x-proxied-to')).toBe('/api')

    // Test /blog route
    const blogResponse = await adapter.execute(routeBasedProxyWorker, {
      url: 'http://localhost:8787/blog/post-1',
      method: 'GET',
    })

    expect(blogResponse.status).toBe(200)
    expect(blogResponse.headers.get('x-proxied-to')).toBe('/blog')
    const blogHtml = await blogResponse.text()
    expect(blogHtml).toContain('Blog Backend')

    // Test default route
    const defaultResponse = await adapter.execute(routeBasedProxyWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(defaultResponse.status).toBe(200)
    const defaultHtml = await defaultResponse.text()
    expect(defaultHtml).toContain('Main Site')
  })

  /**
   * Example: Rewrite URLs in HTML
   *
   * Modify URLs in HTML content (common for CDN or proxy scenarios).
   */
  const rewriteUrlsWorker = `
export default {
  async fetch(request) {
    const originalHtml = \`<!DOCTYPE html>
<html>
<body>
  <a href="https://old-domain.com/page1">Link 1</a>
  <a href="https://old-domain.com/page2">Link 2</a>
  <img src="https://old-domain.com/images/logo.png" />
  <script src="https://old-domain.com/scripts/app.js"></script>
</body>
</html>\`;

    // Rewrite all URLs from old-domain.com to new-domain.com
    const rewrittenHtml = originalHtml.replace(
      /https:\\/\\/old-domain\\.com/g,
      'https://new-domain.com'
    );

    return new Response(rewrittenHtml, {
      headers: {
        'Content-Type': 'text/html',
      },
    });
  },
};
`

  it('should rewrite URLs in HTML content', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(rewriteUrlsWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const html = await response.text()
    expect(html).toContain('https://new-domain.com/page1')
    expect(html).toContain('https://new-domain.com/page2')
    expect(html).toContain('https://new-domain.com/images/logo.png')
    expect(html).toContain('https://new-domain.com/scripts/app.js')
    expect(html).not.toContain('old-domain.com')
  })

  /**
   * Example: Add CORS Headers for API Proxy
   *
   * Proxy API requests with CORS headers.
   */
  const corsProxyWorker = `
export default {
  async fetch(request) {
    // Simulate API response
    const apiResponse = JSON.stringify({ data: 'from-api', success: true });

    // Add CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    };

    // Handle preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders,
      });
    }

    return new Response(apiResponse, {
      headers: {
        'Content-Type': 'application/json',
        ...corsHeaders,
      },
    });
  },
};
`

  it('should add CORS headers to proxied API', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test actual request
    const response = await adapter.execute(corsProxyWorker, {
      url: 'http://localhost:8787/api/data',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-methods')).toContain('GET')

    // Test preflight
    const preflightResponse = await adapter.execute(corsProxyWorker, {
      url: 'http://localhost:8787/api/data',
      method: 'OPTIONS',
    })

    expect(preflightResponse.status).toBe(204)
    expect(preflightResponse.headers.get('access-control-allow-origin')).toBe('*')
    expect(preflightResponse.headers.get('access-control-max-age')).toBe('86400')
  })

  /**
   * Example: Error Handling for Fetch
   *
   * Handling errors when fetching remote content.
   */
  const errorHandlingWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const simulateError = url.searchParams.get('error');

    if (simulateError === 'network') {
      // Simulate network error
      return new Response(
        JSON.stringify({ error: 'Network error', message: 'Failed to reach upstream server' }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    if (simulateError === 'timeout') {
      // Simulate timeout
      return new Response(
        JSON.stringify({ error: 'Timeout', message: 'Upstream server timed out' }),
        {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Success case
    return new Response(
      JSON.stringify({ success: true, data: 'fetched content' }),
      {
        headers: { 'Content-Type': 'application/json' },
      }
    );
  },
};
`

  it('should handle fetch errors gracefully', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test network error
    const networkError = await adapter.execute(errorHandlingWorker, {
      url: 'http://localhost:8787/?error=network',
      method: 'GET',
    })

    expect(networkError.status).toBe(502)
    const networkJson = await networkError.json() as { error: string }
    expect(networkJson.error).toBe('Network error')

    // Test timeout
    const timeoutError = await adapter.execute(errorHandlingWorker, {
      url: 'http://localhost:8787/?error=timeout',
      method: 'GET',
    })

    expect(timeoutError.status).toBe(504)
    const timeoutJson = await timeoutError.json() as { error: string }
    expect(timeoutJson.error).toBe('Timeout')

    // Test success
    const successResponse = await adapter.execute(errorHandlingWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(successResponse.status).toBe(200)
    const successJson = await successResponse.json() as { success: boolean }
    expect(successJson.success).toBe(true)
  })
})
