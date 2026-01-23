/**
 * Redirect Examples Test
 *
 * Tests redirect patterns from official Cloudflare examples.
 * Covers simple redirects, URL rewrites, and domain redirects.
 *
 * Source: https://developers.cloudflare.com/workers/examples/redirect/
 *
 * @module examples/redirect
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: Redirect', () => {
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
   * Example: Simple Redirect
   *
   * From: https://developers.cloudflare.com/workers/examples/redirect/
   *
   * Basic redirect to a fixed destination URL.
   */
  const simpleRedirectWorker = `
export default {
  async fetch(request) {
    const destinationURL = "https://example.com";
    const statusCode = 301;
    return Response.redirect(destinationURL, statusCode);
  },
};
`

  it('should perform simple 301 redirect', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(simpleRedirectWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://example.com')
  })

  /**
   * Example: Domain-to-Domain Redirect
   *
   * From: https://developers.cloudflare.com/workers/examples/redirect/
   *
   * Redirect preserving pathname and query string.
   */
  const domainRedirectWorker = `
export default {
  async fetch(request) {
    const base = "https://newdomain.com";
    const statusCode = 301;

    const url = new URL(request.url);
    const { pathname, search } = url;

    const destinationURL = base + pathname + search;

    return Response.redirect(destinationURL, statusCode);
  },
};
`

  it('should redirect preserving path and query', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test with path
    const responseWithPath = await adapter.execute(domainRedirectWorker, {
      url: 'http://localhost:8787/blog/post-1',
      method: 'GET',
    })

    expect(responseWithPath.status).toBe(301)
    expect(responseWithPath.headers.get('location')).toBe('https://newdomain.com/blog/post-1')

    // Test with path and query
    const responseWithQuery = await adapter.execute(domainRedirectWorker, {
      url: 'http://localhost:8787/search?q=test&page=2',
      method: 'GET',
    })

    expect(responseWithQuery.status).toBe(301)
    expect(responseWithQuery.headers.get('location')).toBe('https://newdomain.com/search?q=test&page=2')
  })

  /**
   * Example: Conditional Redirect
   *
   * Redirect based on URL path or query parameters.
   */
  const conditionalRedirectWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Redirect old paths to new paths
    const redirectMap = {
      '/old-page': '/new-page',
      '/legacy': '/modern',
      '/about-us': '/about',
    };

    const newPath = redirectMap[url.pathname];
    if (newPath) {
      const newUrl = new URL(url);
      newUrl.pathname = newPath;
      return Response.redirect(newUrl.toString(), 301);
    }

    return new Response('Page not found', { status: 404 });
  },
};
`

  it('should redirect based on path mapping', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test /old-page redirect
    const response1 = await adapter.execute(conditionalRedirectWorker, {
      url: 'http://localhost:8787/old-page',
      method: 'GET',
    })

    expect(response1.status).toBe(301)
    expect(response1.headers.get('location')).toBe('http://localhost:8787/new-page')

    // Test /legacy redirect
    const response2 = await adapter.execute(conditionalRedirectWorker, {
      url: 'http://localhost:8787/legacy',
      method: 'GET',
    })

    expect(response2.status).toBe(301)
    expect(response2.headers.get('location')).toBe('http://localhost:8787/modern')

    // Test non-mapped path (should 404)
    const response3 = await adapter.execute(conditionalRedirectWorker, {
      url: 'http://localhost:8787/other-page',
      method: 'GET',
    })

    expect(response3.status).toBe(404)
  })

  /**
   * Example: 302 Temporary Redirect
   *
   * Use 302 for temporary redirects.
   */
  const temporaryRedirectWorker = `
export default {
  async fetch(request) {
    // Temporary redirect (302) - the resource may come back to this URL
    return Response.redirect("https://temporary-location.com/maintenance", 302);
  },
};
`

  it('should perform 302 temporary redirect', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(temporaryRedirectWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('https://temporary-location.com/maintenance')
  })

  /**
   * Example: HTTP to HTTPS Redirect
   *
   * Common pattern for forcing HTTPS.
   */
  const httpsRedirectWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Check if already HTTPS
    if (url.protocol === 'https:') {
      return new Response('Already using HTTPS', { status: 200 });
    }

    // Redirect to HTTPS
    url.protocol = 'https:';
    return Response.redirect(url.toString(), 301);
  },
};
`

  it('should redirect HTTP to HTTPS', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Note: miniflare runs on HTTP, so we test the redirect logic
    const response = await adapter.execute(httpsRedirectWorker, {
      url: 'http://localhost:8787/page?param=value',
      method: 'GET',
    })

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://localhost:8787/page?param=value')
  })

  /**
   * Example: Redirect with Query Parameter
   *
   * Redirect based on a query parameter.
   */
  const queryParamRedirectWorker = `
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const redirectTo = url.searchParams.get('redirect_to');

    if (redirectTo) {
      // Validate the redirect URL (basic check)
      try {
        const redirectUrl = new URL(redirectTo);
        // Only allow redirects to trusted domains
        const trustedDomains = ['example.com', 'trusted.com'];
        if (trustedDomains.includes(redirectUrl.hostname)) {
          return Response.redirect(redirectTo, 302);
        }
      } catch {
        // Invalid URL
      }
      return new Response('Invalid redirect URL', { status: 400 });
    }

    return new Response('No redirect specified', { status: 200 });
  },
};
`

  it('should redirect based on query parameter with validation', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Test valid redirect
    const response1 = await adapter.execute(queryParamRedirectWorker, {
      url: 'http://localhost:8787/?redirect_to=https://example.com/page',
      method: 'GET',
    })

    expect(response1.status).toBe(302)
    expect(response1.headers.get('location')).toBe('https://example.com/page')

    // Test invalid domain (should reject)
    const response2 = await adapter.execute(queryParamRedirectWorker, {
      url: 'http://localhost:8787/?redirect_to=https://untrusted.com/malicious',
      method: 'GET',
    })

    expect(response2.status).toBe(400)

    // Test no redirect parameter
    const response3 = await adapter.execute(queryParamRedirectWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response3.status).toBe(200)
  })
})
