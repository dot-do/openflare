# @openflare/kv

Portable KV Namespace - run Cloudflare KV anywhere. This package provides a KVNamespace-compatible implementation that can use either Durable Object storage or in-memory storage.

## Installation

```bash
npm install @openflare/kv
```

## Basic Usage

```typescript
import { createKV } from '@openflare/kv';

// Create a standalone KV namespace (in-memory, for testing)
const kv = createKV({ standalone: true });

// Store a value
await kv.put('greeting', 'Hello, World!');

// Retrieve a value
const value = await kv.get('greeting');
console.log(value); // 'Hello, World!'

// Delete a value
await kv.delete('greeting');
```

## API Overview

### KV Class

- `get(key, options?)` - Get a value by key
- `put(key, value, options?)` - Store a value
- `delete(key)` - Delete a key
- `list(options?)` - List keys with optional prefix filtering
- `getWithMetadata(key, options?)` - Get value with its metadata

### Get Options

```typescript
interface KVGetOptions {
  type?: 'text' | 'json' | 'arrayBuffer' | 'stream';
  cacheTtl?: number;  // Cache for N seconds
}

// Get as text (default)
const text = await kv.get('key');

// Get as JSON
const data = await kv.get('key', { type: 'json' });

// Get as ArrayBuffer
const buffer = await kv.get('key', { type: 'arrayBuffer' });

// Get as ReadableStream
const stream = await kv.get('key', { type: 'stream' });
```

### Put Options

```typescript
interface KVPutOptions {
  expiration?: number;      // Unix timestamp in seconds
  expirationTtl?: number;   // TTL in seconds from now
  metadata?: Record<string, unknown>;
}

// Store with expiration
await kv.put('session', token, { expirationTtl: 3600 }); // 1 hour

// Store with metadata
await kv.put('user:123', userData, {
  metadata: { createdAt: Date.now() }
});
```

### List Options

```typescript
interface KVListOptions {
  prefix?: string;
  limit?: number;
  cursor?: string;
}

// List all keys
const result = await kv.list();

// List with prefix
const users = await kv.list({ prefix: 'user:' });

// Paginate through results
let cursor: string | undefined;
do {
  const page = await kv.list({ limit: 100, cursor });
  console.log(page.keys);
  cursor = page.cursor;
} while (!page.list_complete);
```

## Using with Durable Objects

For persistent storage backed by a Durable Object:

```typescript
import { createKV } from '@openflare/kv';
import { StatelessDOState } from '@openflare/do';

// Create with DO state for persistent storage
const state = new StatelessDOState({ id: 'my-kv' });
const kv = createKV({ state });

// Now operations are persisted to the DO
await kv.put('key', 'value');
```

## Standalone Mode

For testing or ephemeral storage:

```typescript
import { createKV } from '@openflare/kv';

// Standalone mode uses in-memory storage
const kv = createKV({ standalone: true });

// Optional: set cache size
const kv = createKV({ standalone: true, cacheSize: 5000 });
```

## Metadata

Store and retrieve metadata with values:

```typescript
await kv.put('key', 'value', {
  metadata: { version: 1, author: 'alice' }
});

const { value, metadata } = await kv.getWithMetadata('key');
console.log(metadata); // { version: 1, author: 'alice' }
```

## Caching

Enable read-through caching for frequently accessed keys:

```typescript
// Cache for 60 seconds
const value = await kv.get('hot-key', { cacheTtl: 60 });

// Subsequent reads within TTL use cached value
const cached = await kv.get('hot-key', { cacheTtl: 60 });
```

## Documentation

For full documentation, visit [openflare.dev/docs/kv](https://openflare.dev/docs/kv).

## License

MIT
