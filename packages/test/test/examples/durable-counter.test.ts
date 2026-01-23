/**
 * Durable Objects Counter Example Test
 *
 * Tests the classic Durable Objects counter pattern from official Cloudflare examples.
 * Durable Objects provide strongly consistent storage and coordination.
 *
 * Source: https://developers.cloudflare.com/durable-objects/examples/build-a-counter/
 *
 * Note: These tests use simulated DO behavior since full DO execution
 * requires workerd. The patterns demonstrate the API contract.
 *
 * @module examples/durable-counter
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

describe('Cloudflare Examples: Durable Objects Counter', () => {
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
   * Example: Simulated Counter Pattern
   *
   * This simulates the Durable Object counter pattern using KV
   * to demonstrate the API contract. In production, you would use
   * actual Durable Objects with their ctx.storage API.
   *
   * From: https://developers.cloudflare.com/durable-objects/examples/build-a-counter/
   */
  const counterWorker = `
// This simulates a Durable Objects counter pattern using in-memory state
// In production, this would be a real Durable Object class

const counters = new Map();

function getCounter(name) {
  if (!counters.has(name)) {
    counters.set(name, 0);
  }
  return counters.get(name);
}

function setCounter(name, value) {
  counters.set(name, value);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const name = url.searchParams.get('name');

    if (!name) {
      return new Response(
        'Select a counter by using the "name" URL query string parameter, e.g., ?name=A',
        { status: 400 }
      );
    }

    let count = null;

    switch (url.pathname) {
      case '/increment': {
        const amount = parseInt(url.searchParams.get('amount') || '1', 10);
        count = getCounter(name) + amount;
        setCounter(name, count);
        break;
      }
      case '/decrement': {
        const amount = parseInt(url.searchParams.get('amount') || '1', 10);
        count = getCounter(name) - amount;
        setCounter(name, count);
        break;
      }
      case '/':
      case '/value':
        count = getCounter(name);
        break;
      case '/reset':
        count = 0;
        setCounter(name, 0);
        break;
      default:
        return new Response('Not found', { status: 404 });
    }

    return new Response(\`Counter '\${name}' count: \${count}\`);
  },
};
`

  it('should get initial counter value (0)', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/?name=testCounter',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toContain("Counter 'testCounter' count: 0")
  })

  it('should increment counter', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=incrementTest',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toContain("count: 1")
  })

  it('should increment counter by custom amount', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Start fresh
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/reset?name=customAmount',
      method: 'GET',
    })

    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=customAmount&amount=5',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toContain("count: 5")
  })

  it('should decrement counter', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Start fresh
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/reset?name=decrementTest',
      method: 'GET',
    })

    // Increment first
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=decrementTest&amount=10',
      method: 'GET',
    })

    // Then decrement
    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/decrement?name=decrementTest&amount=3',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toContain("count: 7")
  })

  it('should reset counter to zero', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Increment to non-zero
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=resetTest&amount=50',
      method: 'GET',
    })

    // Reset
    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/reset?name=resetTest',
      method: 'GET',
    })

    expect(response.status).toBe(200)

    const text = await response.text()
    expect(text).toContain("count: 0")
  })

  it('should require counter name parameter', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/',
      method: 'GET',
    })

    expect(response.status).toBe(400)

    const text = await response.text()
    expect(text).toContain('name')
  })

  it('should return 404 for unknown paths', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    const response = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/unknown?name=test',
      method: 'GET',
    })

    expect(response.status).toBe(404)
  })

  /**
   * Example: Multiple Independent Counters
   *
   * Each named counter is independent - this demonstrates the
   * isolation property of Durable Objects.
   */
  it('should maintain independent counters', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Reset both counters
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/reset?name=counterA',
      method: 'GET',
    })
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/reset?name=counterB',
      method: 'GET',
    })

    // Increment counter A by 3
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=counterA&amount=3',
      method: 'GET',
    })

    // Increment counter B by 7
    await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/increment?name=counterB&amount=7',
      method: 'GET',
    })

    // Verify they are independent
    const responseA = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/value?name=counterA',
      method: 'GET',
    })

    const responseB = await adapter.execute(counterWorker, {
      url: 'http://localhost:8787/value?name=counterB',
      method: 'GET',
    })

    const textA = await responseA.text()
    const textB = await responseB.text()

    expect(textA).toContain("count: 3")
    expect(textB).toContain("count: 7")
  })

  /**
   * Example: JSON Response Counter
   *
   * A variation that returns JSON instead of plain text.
   */
  const jsonCounterWorker = `
const counters = new Map();

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const name = url.searchParams.get('name');

    if (!name) {
      return Response.json({ error: 'Name parameter required' }, { status: 400 });
    }

    // Initialize if not exists
    if (!counters.has(name)) {
      counters.set(name, 0);
    }

    const action = url.pathname.slice(1) || 'get';
    let value = counters.get(name);

    switch (action) {
      case 'increment':
        value += 1;
        counters.set(name, value);
        break;
      case 'decrement':
        value -= 1;
        counters.set(name, value);
        break;
      case 'set':
        const newValue = parseInt(url.searchParams.get('value') || '0', 10);
        value = newValue;
        counters.set(name, value);
        break;
      case 'get':
      case 'value':
        // Just return current value
        break;
      default:
        return Response.json({ error: 'Unknown action' }, { status: 404 });
    }

    return Response.json({
      name,
      value,
      action,
      timestamp: Date.now(),
    });
  },
};
`

  it('should return counter state as JSON', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Set initial value
    await adapter.execute(jsonCounterWorker, {
      url: 'http://localhost:8787/set?name=jsonCounter&value=42',
      method: 'GET',
    })

    // Increment
    const response = await adapter.execute(jsonCounterWorker, {
      url: 'http://localhost:8787/increment?name=jsonCounter',
      method: 'GET',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')

    const json = await response.json() as {
      name: string
      value: number
      action: string
      timestamp: number
    }

    expect(json.name).toBe('jsonCounter')
    expect(json.value).toBe(43)
    expect(json.action).toBe('increment')
    expect(typeof json.timestamp).toBe('number')
  })

  /**
   * Example: Atomic Counter Operations
   *
   * Demonstrates that Durable Objects provide atomicity guarantees.
   * Multiple operations on the same DO are serialized.
   */
  const atomicCounterWorker = `
const counters = new Map();

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const name = url.searchParams.get('name') || 'default';

    // Initialize if not exists
    if (!counters.has(name)) {
      counters.set(name, { value: 0, operations: 0 });
    }

    const counter = counters.get(name);

    if (url.pathname === '/increment') {
      // Simulate atomic read-modify-write
      const oldValue = counter.value;
      counter.value = oldValue + 1;
      counter.operations += 1;

      return Response.json({
        name,
        oldValue,
        newValue: counter.value,
        totalOperations: counter.operations,
      });
    }

    if (url.pathname === '/stats') {
      return Response.json({
        name,
        value: counter.value,
        totalOperations: counter.operations,
      });
    }

    return Response.json({
      name,
      value: counter.value,
    });
  },
};
`

  it('should track atomic operations', async () => {
    if (!miniflareAvailable) {
      console.log('Skipping: miniflare not available')
      return
    }

    // Perform multiple increments
    for (let i = 0; i < 5; i++) {
      await adapter.execute(atomicCounterWorker, {
        url: 'http://localhost:8787/increment?name=atomicTest',
        method: 'GET',
      })
    }

    // Check stats
    const response = await adapter.execute(atomicCounterWorker, {
      url: 'http://localhost:8787/stats?name=atomicTest',
      method: 'GET',
    })

    const json = await response.json() as {
      value: number
      totalOperations: number
    }

    expect(json.value).toBe(5)
    expect(json.totalOperations).toBe(5)
  })
})
