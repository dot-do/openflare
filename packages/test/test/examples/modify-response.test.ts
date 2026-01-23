/**
 * Modify Response Examples Test
 *
 * Tests response modification patterns from official Cloudflare examples.
 * Since Response objects are immutable, modifications require creating
 * new Response objects with the desired changes.
 *
 * Source: https://developers.cloudflare.com/workers/examples/modify-response/
 *
 * @module examples/modify-response
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: Modify Response', () => {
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
   * Example: Add Custom Header
   *
   * Adding custom headers to a response.
   */
  const addHeaderWorker = `
export default {
  async fetch(request) {
    // Create base response
    const response = new Response('Hello with custom header', {
      status: 200,
    });

    // Clone to make headers mutable
    const newResponse = new Response(response.body, response);

    // Add custom header
    newResponse.headers.set('X-Custom-Header', 'OpenFlare-Processed');
    newResponse.headers.set('X-Request-ID', '12345');

    return newResponse;
  },
};
`

  it('should add custom headers to response', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(addHeaderWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-custom-header')).toBe('OpenFlare-Processed')
    expect(response.headers.get('x-request-id')).toBe('12345')
  })

  /**
   * Example: Modify Status Code
   *
   * Changing the status code of a response.
   */
  const modifyStatusWorker = `
export default {
  async fetch(request) {
    // Original response might be 200, but we want to change it
    const originalBody = 'This resource has moved';

    // Create response with modified status
    return new Response(originalBody, {
      status: 301,
      statusText: 'Moved Permanently',
      headers: {
        'Location': 'https://newlocation.com/resource',
      },
    });
  },
};
`

  it('should modify response status code', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(modifyStatusWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(301)
    expect(response.statusText).toBe('Moved Permanently')
    expect(response.headers.get('location')).toBe('https://newlocation.com/resource')
  })

  /**
   * Example: Delete Headers
   *
   * From: https://developers.cloudflare.com/workers/examples/alter-headers/
   *
   * Removing sensitive or unwanted headers from a response.
   */
  const deleteHeadersWorker = `
export default {
  async fetch(request) {
    // Create response with headers we want to remove
    const originalResponse = new Response('Content', {
      headers: {
        'X-Powered-By': 'SuperServer/1.0',
        'Server': 'Apache',
        'X-Debug-Info': 'debug123',
        'Content-Type': 'text/plain',
      },
    });

    // Clone and remove sensitive headers
    const newResponse = new Response(originalResponse.body, originalResponse);
    newResponse.headers.delete('X-Powered-By');
    newResponse.headers.delete('Server');
    newResponse.headers.delete('X-Debug-Info');

    return newResponse;
  },
};
`

  it('should delete sensitive headers from response', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(deleteHeadersWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-powered-by')).toBeNull()
    expect(response.headers.get('server')).toBeNull()
    expect(response.headers.get('x-debug-info')).toBeNull()
    // Content-Type should still exist
    expect(response.headers.get('content-type')).toBe('text/plain')
  })

  /**
   * Example: Modify Response Body (JSON)
   *
   * Modifying JSON response body.
   */
  const modifyJsonBodyWorker = `
export default {
  async fetch(request) {
    // Simulate original JSON response
    const originalData = {
      items: [
        { id: 1, name: 'Item 1' },
        { id: 2, name: 'Item 2' },
      ],
    };

    // Modify the data
    const modifiedData = {
      ...originalData,
      metadata: {
        processedBy: 'OpenFlare',
        timestamp: Date.now(),
      },
      itemCount: originalData.items.length,
    };

    return Response.json(modifiedData);
  },
};
`

  it('should modify JSON response body', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(modifyJsonBodyWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const json = await response.json() as {
      items: Array<{ id: number; name: string }>
      metadata: { processedBy: string; timestamp: number }
      itemCount: number
    }

    expect(json.items).toHaveLength(2)
    expect(json.metadata.processedBy).toBe('OpenFlare')
    expect(json.itemCount).toBe(2)
  })

  /**
   * Example: Append to Response Body
   *
   * Adding content to an HTML response.
   */
  const appendToBodyWorker = `
export default {
  async fetch(request) {
    const originalHtml = '<html><body><h1>Original Content</h1></body></html>';

    // Inject script before closing body tag
    const injectedScript = '<script>console.log("Injected by OpenFlare")</script>';
    const modifiedHtml = originalHtml.replace('</body>', injectedScript + '</body>');

    return new Response(modifiedHtml, {
      headers: {
        'Content-Type': 'text/html',
      },
    });
  },
};
`

  it('should append content to HTML body', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(appendToBodyWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const html = await response.text()
    expect(html).toContain('<h1>Original Content</h1>')
    expect(html).toContain('console.log("Injected by OpenFlare")')
    expect(html).toMatch(/<script>.*<\/script><\/body>/)
  })

  /**
   * Example: Copy Header Values
   *
   * From: https://developers.cloudflare.com/workers/examples/modify-response/
   *
   * Copying values between headers.
   */
  const copyHeaderWorker = `
export default {
  async fetch(request) {
    const headerNameSrc = 'X-Source-Value';
    const headerNameDst = 'X-Destination-Value';

    // Create response with source header
    const response = new Response('Header copy test', {
      headers: {
        [headerNameSrc]: 'copied-value',
      },
    });

    // Clone and copy header value
    const newResponse = new Response(response.body, response);
    const srcValue = newResponse.headers.get(headerNameSrc);

    if (srcValue !== null) {
      newResponse.headers.set(headerNameDst, srcValue);
    }

    return newResponse;
  },
};
`

  it('should copy header values', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(copyHeaderWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-source-value')).toBe('copied-value')
    expect(response.headers.get('x-destination-value')).toBe('copied-value')
  })

  /**
   * Example: Add Security Headers
   *
   * Common pattern for adding security headers to all responses.
   */
  const securityHeadersWorker = `
export default {
  async fetch(request) {
    const response = new Response('Secure content', {
      headers: {
        'Content-Type': 'text/html',
      },
    });

    // Clone and add security headers
    const secureResponse = new Response(response.body, response);

    // Add security headers
    secureResponse.headers.set('X-Content-Type-Options', 'nosniff');
    secureResponse.headers.set('X-Frame-Options', 'DENY');
    secureResponse.headers.set('X-XSS-Protection', '1; mode=block');
    secureResponse.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    secureResponse.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'"
    );

    return secureResponse;
  },
};
`

  it('should add security headers to response', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(securityHeadersWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('x-xss-protection')).toBe('1; mode=block')
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
  })
})
