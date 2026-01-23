/**
 * KV Operations Examples Test
 *
 * Tests Workers KV patterns from official Cloudflare examples.
 * KV is a global, low-latency key-value data store.
 *
 * Source: https://developers.cloudflare.com/kv/
 * Source: https://developers.cloudflare.com/kv/examples/cache-data-with-workers-kv/
 *
 * @module examples/kv-operations
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: KV Operations', () => {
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
   * Example: Basic KV Get/Put
   *
   * Simple key-value storage operations.
   */
  const basicKvWorker = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');
    const value = url.searchParams.get('value');

    if (!key) {
      return Response.json({ error: 'Key is required' }, { status: 400 });
    }

    // PUT operation
    if (request.method === 'PUT' && value) {
      await env.MY_KV.put(key, value);
      return Response.json({ success: true, key, value });
    }

    // GET operation
    if (request.method === 'GET') {
      const stored = await env.MY_KV.get(key);
      if (stored === null) {
        return Response.json({ error: 'Key not found' }, { status: 404 });
      }
      return Response.json({ key, value: stored });
    }

    // DELETE operation
    if (request.method === 'DELETE') {
      await env.MY_KV.delete(key);
      return Response.json({ success: true, deleted: key });
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  },
};
`

  it('should perform basic KV put operation', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(basicKvWorker, {
      url: 'http://localhost:8787/?key=mykey&value=myvalue',
      method: 'PUT',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    expect(response.status).toBe(200)

    const json = await response.json() as { success: boolean; key: string; value: string }
    expect(json.success).toBe(true)
    expect(json.key).toBe('mykey')
    expect(json.value).toBe('myvalue')
  })

  it('should perform basic KV get operation', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // First put a value
    await adapter.execute(basicKvWorker, {
      url: 'http://localhost:8787/?key=testkey&value=testvalue',
      method: 'PUT',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    // Then get it
    const response = await adapter.execute(basicKvWorker, {
      url: 'http://localhost:8787/?key=testkey',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    expect(response.status).toBe(200)

    const json = await response.json() as { key: string; value: string }
    expect(json.key).toBe('testkey')
    expect(json.value).toBe('testvalue')
  })

  /**
   * Example: KV with JSON Values
   *
   * Storing and retrieving JSON data in KV.
   */
  const jsonKvWorker = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');

    if (!key) {
      return Response.json({ error: 'Key is required' }, { status: 400 });
    }

    // Store JSON
    if (request.method === 'POST') {
      const body = await request.json();
      await env.CACHE_KV.put(key, JSON.stringify(body));
      return Response.json({ success: true, stored: body });
    }

    // Retrieve JSON
    if (request.method === 'GET') {
      const stored = await env.CACHE_KV.get(key, { type: 'json' });
      if (stored === null) {
        return Response.json({ error: 'Not found' }, { status: 404 });
      }
      return Response.json({ data: stored });
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  },
};
`

  it('should store and retrieve JSON values in KV', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const testData = { name: 'Test User', age: 30, tags: ['a', 'b', 'c'] }

    // Store JSON
    const putResponse = await adapter.execute(jsonKvWorker, {
      url: 'http://localhost:8787/?key=user:123',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testData),
      bindings: {
        kv: [{ name: 'CACHE_KV' }],
      },
    })

    expect(putResponse.status).toBe(200)

    // Retrieve JSON
    const getResponse = await adapter.execute(jsonKvWorker, {
      url: 'http://localhost:8787/?key=user:123',
      method: 'GET',
      bindings: {
        kv: [{ name: 'CACHE_KV' }],
      },
    })

    expect(getResponse.status).toBe(200)

    const json = await getResponse.json() as { data: typeof testData }
    expect(json.data.name).toBe('Test User')
    expect(json.data.age).toBe(30)
    expect(json.data.tags).toEqual(['a', 'b', 'c'])
  })

  /**
   * Example: KV List Keys
   *
   * Listing keys with optional prefix filtering.
   */
  const listKeysWorker = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const prefix = url.searchParams.get('prefix') || '';
    const limit = parseInt(url.searchParams.get('limit') || '100', 10);

    const result = await env.MY_KV.list({ prefix, limit });

    return Response.json({
      keys: result.keys.map(k => k.name),
      list_complete: result.list_complete,
      cursor: result.cursor,
    });
  },
};
`

  it('should list KV keys with prefix', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // First, add some test keys
    const setupWorker = `
export default {
  async fetch(request, env) {
    await env.MY_KV.put('user:1', 'Alice');
    await env.MY_KV.put('user:2', 'Bob');
    await env.MY_KV.put('config:theme', 'dark');
    await env.MY_KV.put('config:lang', 'en');
    return new Response('Setup complete');
  },
};
`
    await adapter.execute(setupWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    // List all keys
    const allKeysResponse = await adapter.execute(listKeysWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    const allKeys = await allKeysResponse.json() as { keys: string[] }
    expect(allKeys.keys.length).toBeGreaterThanOrEqual(4)

    // List only user: prefix
    const userKeysResponse = await adapter.execute(listKeysWorker, {
      url: 'http://localhost:8787/?prefix=user:',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    const userKeys = await userKeysResponse.json() as { keys: string[] }
    expect(userKeys.keys.every(k => k.startsWith('user:'))).toBe(true)
  })

  /**
   * Example: KV with Expiration
   *
   * Setting expiration on KV values for caching.
   * Note: In tests, we verify the API call works, not actual expiration timing.
   */
  const expirationKvWorker = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');
    const value = url.searchParams.get('value');
    const ttl = parseInt(url.searchParams.get('ttl') || '60', 10);

    if (!key) {
      return Response.json({ error: 'Key is required' }, { status: 400 });
    }

    if (value) {
      // Put with expiration TTL in seconds
      await env.MY_KV.put(key, value, { expirationTtl: ttl });
      return Response.json({ success: true, key, ttl });
    }

    // Get value
    const stored = await env.MY_KV.get(key);
    return Response.json({ key, value: stored, exists: stored !== null });
  },
};
`

  it('should store KV values with expiration', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(expirationKvWorker, {
      url: 'http://localhost:8787/?key=cache:data&value=cached-content&ttl=3600',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    expect(response.status).toBe(200)

    const json = await response.json() as { success: boolean; key: string; ttl: number }
    expect(json.success).toBe(true)
    expect(json.ttl).toBe(3600)
  })

  /**
   * Example: KV with Metadata
   *
   * Storing metadata alongside KV values.
   */
  const metadataKvWorker = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');

    if (!key) {
      return Response.json({ error: 'Key is required' }, { status: 400 });
    }

    if (request.method === 'PUT') {
      const value = 'stored-value';
      const metadata = {
        createdAt: new Date().toISOString(),
        createdBy: 'worker',
        version: 1,
      };

      await env.MY_KV.put(key, value, { metadata });
      return Response.json({ success: true, key, metadata });
    }

    // Get with metadata
    const result = await env.MY_KV.getWithMetadata(key);
    if (result.value === null) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }

    return Response.json({
      key,
      value: result.value,
      metadata: result.metadata,
    });
  },
};
`

  it('should store and retrieve KV metadata', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Store with metadata
    const putResponse = await adapter.execute(metadataKvWorker, {
      url: 'http://localhost:8787/?key=item:meta',
      method: 'PUT',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    expect(putResponse.status).toBe(200)

    const putJson = await putResponse.json() as {
      success: boolean
      metadata: { createdBy: string; version: number }
    }
    expect(putJson.success).toBe(true)
    expect(putJson.metadata.createdBy).toBe('worker')

    // Retrieve with metadata
    const getResponse = await adapter.execute(metadataKvWorker, {
      url: 'http://localhost:8787/?key=item:meta',
      method: 'GET',
      bindings: {
        kv: [{ name: 'MY_KV' }],
      },
    })

    expect(getResponse.status).toBe(200)

    const getJson = await getResponse.json() as {
      value: string
      metadata: { version: number }
    }
    expect(getJson.value).toBe('stored-value')
    expect(getJson.metadata.version).toBe(1)
  })

  /**
   * Example: KV Cache Pattern
   *
   * From: https://developers.cloudflare.com/kv/examples/cache-data-with-workers-kv/
   *
   * Using KV as a cache for external API responses.
   */
  const cachePatternWorker = `
export default {
  async fetch(request, env) {
    const cacheKey = 'api:weather:london';
    const CACHE_TTL = 300; // 5 minutes

    // Try to get from cache first
    let cached = await env.CACHE_KV.get(cacheKey, { type: 'json' });
    let fromCache = true;

    if (!cached) {
      fromCache = false;

      // Simulate API response (in real code, this would be a fetch call)
      cached = {
        city: 'London',
        temperature: 15,
        conditions: 'Cloudy',
        fetchedAt: new Date().toISOString(),
      };

      // Store in cache
      await env.CACHE_KV.put(cacheKey, JSON.stringify(cached), {
        expirationTtl: CACHE_TTL,
      });
    }

    return Response.json({
      data: cached,
      fromCache,
      cacheKey,
    });
  },
};
`

  it('should use KV as a cache', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // First call - cache miss
    const firstResponse = await adapter.execute(cachePatternWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
      bindings: {
        kv: [{ name: 'CACHE_KV' }],
      },
    })

    expect(firstResponse.status).toBe(200)

    const firstJson = await firstResponse.json() as {
      data: { city: string }
      fromCache: boolean
    }
    expect(firstJson.fromCache).toBe(false)
    expect(firstJson.data.city).toBe('London')

    // Second call - cache hit
    const secondResponse = await adapter.execute(cachePatternWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
      bindings: {
        kv: [{ name: 'CACHE_KV' }],
      },
    })

    expect(secondResponse.status).toBe(200)

    const secondJson = await secondResponse.json() as {
      fromCache: boolean
    }
    expect(secondJson.fromCache).toBe(true)
  })
})
