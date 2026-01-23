# @openflare/do

Portable Durable Objects runtime - run Cloudflare Durable Objects anywhere. This package provides the core runtime adapter for running DOs on any platform.

## Installation

```bash
npm install @openflare/do
```

## Basic Usage

```typescript
import { StatelessDOState, IcebergAdapter, FencingManager } from '@openflare/do';

// Create a stateless DO state with sql.js-based storage
const state = new StatelessDOState({
  id: 'my-do-instance',
});

// Use the state like a normal Durable Object
await state.storage.put('counter', 42);
const value = await state.storage.get('counter');
console.log(value); // 42
```

## API Overview

### State Management

- `StatelessDOState` - DurableObjectState implementation using sql.js
- `DoSQLStorage` - SQL-based storage for Durable Objects
- `createDoSQLStorage(options)` - Create a new SQL storage instance

### Iceberg Persistence

- `IcebergAdapter` - Persist state to Apache Iceberg format
- `IcebergStateAdapter` - SQLite to Iceberg V2 serialization

### Distributed Locking

- `FencingManager` - Distributed locking for single-writer semantics

### Write-Ahead Log (WAL)

- `R2TransactionLog` - WAL implementation using R2 storage
- `InMemoryTransactionLog` - In-memory WAL for testing

## Iceberg Persistence

Persist DO state to S3-compatible storage in Apache Iceberg format:

```typescript
import { StatelessDOState, IcebergAdapter } from '@openflare/do';

const iceberg = new IcebergAdapter({
  endpoint: 'https://s3.amazonaws.com',
  bucket: 'my-iceberg-bucket',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
});

const state = new StatelessDOState({
  id: 'my-do',
  iceberg,
});

// State is automatically persisted to Iceberg
await state.storage.put('data', { key: 'value' });
await state.saveToIceberg();

// Load state from a snapshot
await state.loadFromIceberg();
```

## Fencing Manager

Ensure single-writer semantics with distributed locking:

```typescript
import { FencingManager } from '@openflare/do';

const fencing = new FencingManager({
  endpoint: 'https://s3.amazonaws.com',
  bucket: 'my-locks-bucket',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
});

// Acquire a lock
const token = await fencing.acquire('my-do-id');
console.log(`Acquired lock at epoch ${token.epoch}`);

// Validate before write
const isValid = await fencing.validateForWrite(token);
if (isValid) {
  // Safe to write
}

// Release the lock
await fencing.release(token);
```

## Write-Ahead Log

Use WAL for crash recovery:

```typescript
import { R2TransactionLog, createLogEntry } from '@openflare/do/wal';

const wal = new R2TransactionLog({
  bucket: r2Bucket,
  prefix: 'wal/',
});

// Log an operation
const entry = createLogEntry('put', { key: 'counter', value: 42 });
await wal.append(entry);

// Recover from WAL
const result = await wal.recover();
console.log(`Recovered ${result.entriesApplied} entries`);
```

## Error Types

### Iceberg Errors

- `IcebergError` - Base Iceberg error
- `NetworkError` - Network request failed
- `AuthenticationError` - Authentication failed
- `NotFoundError` - Resource not found
- `DataCorruptionError` - Data integrity error
- `SchemaVersionError` - Schema version mismatch

### Fencing Errors

- `FencingError` - Base fencing error
- `LockContentionError` - Lock held by another instance
- `TokenError` - Invalid or expired token
- `StaleLeaderError` - Leader epoch has advanced
- `QuorumError` - Failed to achieve quorum

### Domain Errors

- `ValidationError` - Input validation failed
- `UnauthorizedError` - Authentication required
- `ForbiddenError` - Permission denied
- `ConflictError` - Resource conflict
- `TimeoutError` - Operation timed out
- `ServiceUnavailableError` - Service unavailable

## Documentation

For full documentation, visit [openflare.dev/docs/do](https://openflare.dev/docs/do).

## License

MIT
