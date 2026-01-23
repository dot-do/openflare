# @openflare/runtime

OpenFlare unified runtime - run Durable Objects on any infrastructure. This package integrates all OpenFlare components into a single, cohesive runtime.

## Installation

```bash
npm install @openflare/runtime
```

## Basic Usage

```typescript
import { OpenFlareRuntime } from '@openflare/runtime';

// Create the runtime
const runtime = new OpenFlareRuntime({
  iceberg: {
    endpoint: 'https://s3.amazonaws.com',
    bucket: 'my-bucket',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// Initialize
await runtime.initialize();

// Get or create a DO instance
const instance = await runtime.getOrCreate('my-do', 'Counter');

// Use the state
await instance.state.storage.put('count', 0);

// Persist to Iceberg
await runtime.persist(instance.id);

// Shutdown gracefully
await runtime.shutdown();
```

## API Overview

### OpenFlareRuntime Class

- `initialize()` - Initialize the runtime
- `getOrCreate(id, className)` - Get or create a managed DO
- `get(id)` - Get an existing managed DO
- `has(id)` - Check if a DO is managed
- `list()` - List all managed DOs
- `persist(id)` - Persist a DO's state
- `checkpoint()` - Checkpoint all dirty DOs
- `release(id, options?)` - Release a managed DO
- `shutdown(options?)` - Gracefully shutdown

### Runtime Configuration

```typescript
interface RuntimeConfig {
  instanceId?: string;          // Unique runtime instance ID
  iceberg: IcebergConfig;       // Iceberg storage config
  fencing?: FencingConfig;      // Distributed lock config
  workerd?: WorkerdManagerOptions; // Workerd process config
  autoAcquireLock?: boolean;    // Auto-acquire locks (default: true)
  autoPersist?: boolean;        // Auto-persist on shutdown (default: true)
  checkpointIntervalMs?: number; // Checkpoint interval (default: 60000)
}
```

### Managed DO Instance

```typescript
interface ManagedDOInstance {
  id: string;
  className: string;
  state: StatelessDOState;
  fencingToken: FencingToken | null;
  loaded: boolean;
  dirty: boolean;
  lastCheckpoint: Date | null;
}
```

## Event System

Subscribe to runtime lifecycle events:

```typescript
const unsubscribe = runtime.on((event, data) => {
  switch (event) {
    case 'initialized':
      console.log(`Runtime initialized: ${data.instanceId}`);
      break;
    case 'do:created':
      console.log(`DO created: ${data.doId}`);
      break;
    case 'do:loaded':
      console.log(`DO loaded: ${data.doId}`);
      break;
    case 'do:saved':
      console.log(`DO saved: ${data.doId}`);
      break;
    case 'lock:acquired':
      console.log(`Lock acquired: ${data.doId} epoch ${data.epoch}`);
      break;
    case 'checkpoint':
      console.log(`Checkpointed ${data.count} DOs`);
      break;
    case 'error':
      console.error(`Error in ${data.type}:`, data.error);
      break;
    case 'shutdown':
      console.log('Runtime shutdown');
      break;
  }
});

// Unsubscribe when done
unsubscribe();
```

## Workerd Integration

Spawn and manage workerd processes:

```typescript
import { OpenFlareRuntime, createWorkerdConfig } from '@openflare/runtime';

const runtime = new OpenFlareRuntime({
  iceberg: { /* ... */ },
  workerd: {
    binaryPath: '/usr/local/bin/workerd',
  },
});

await runtime.initialize();

// Spawn a workerd process
const config = createWorkerdConfig({
  workers: [{
    name: 'my-worker',
    script: './worker.js',
  }],
});

const process = await runtime.spawnWorkerd(config);

// Stop the process
await runtime.stopWorkerd(process.id);
```

## Distributed Locking

The runtime automatically manages distributed locks:

```typescript
// Locks are acquired automatically when autoAcquireLock is true
const instance = await runtime.getOrCreate('my-do', 'Counter');
console.log(instance.fencingToken?.epoch); // Current epoch

// Access the fencing manager directly
const isLeader = await runtime.fencing.validateForWrite(instance.fencingToken);
```

## Graceful Shutdown

```typescript
// Handle process signals
process.on('SIGTERM', async () => {
  await runtime.shutdown({
    persist: true,      // Persist dirty state
    timeoutMs: 30000,   // Timeout for shutdown operations
  });
  process.exit(0);
});
```

## Error Types

- `RuntimeError` - Base runtime error
- `DONotFoundError` - Durable Object not found
- `NotInitializedError` - Runtime not initialized
- `PersistenceError` - State persistence failed

## Re-exports

This package re-exports from `@openflare/do` and `@openflare/api`:

```typescript
// From @openflare/do
export {
  StatelessDOState,
  IcebergAdapter,
  FencingManager,
  IcebergError,
  FencingError,
  LockContentionError,
  StaleLeaderError,
};

// From @openflare/api
export {
  WorkerdManager,
  createWorkerdConfig,
};
```

## Documentation

For full documentation, visit [openflare.dev/docs/runtime](https://openflare.dev/docs/runtime).

## License

MIT
