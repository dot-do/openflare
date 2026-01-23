# @openflare/queues

Portable Queues - run Cloudflare Queues anywhere. This package provides a Queue-compatible implementation for message passing with support for batching, retries, and dead letter queues.

## Installation

```bash
npm install @openflare/queues
```

## Basic Usage

```typescript
import { createQueue } from '@openflare/queues';

// Create a queue
const queue = createQueue('my-queue');

// Send a message
await queue.send({ type: 'order', orderId: '12345' });

// Send a batch of messages
await queue.sendBatch([
  { body: { type: 'email', to: 'alice@example.com' } },
  { body: { type: 'email', to: 'bob@example.com' } },
]);

// Process messages
const batch = queue.createMessageBatch();
for (const message of batch.messages) {
  console.log(message.body);
  message.ack(); // Acknowledge successful processing
}
```

## API Overview

### Queue Class

- `send(body, options?)` - Send a single message
- `sendBatch(messages, options?)` - Send multiple messages
- `createMessageBatch()` - Get pending messages for processing
- `getStats()` - Get queue statistics

### Message Interface

```typescript
interface Message<Body> {
  readonly id: string;
  readonly timestamp: Date;
  readonly body: Body;
  readonly attempts: number;

  ack(): void;              // Acknowledge the message
  retry(options?): void;    // Retry with optional delay
}
```

### Send Options

```typescript
interface QueueSendOptions {
  contentType?: 'json' | 'text' | 'bytes' | 'v8';
  delaySeconds?: number;  // Delay before message is visible
}

// Send with delay
await queue.send(data, { delaySeconds: 30 });
```

## Queue Configuration

```typescript
import { createQueue } from '@openflare/queues';

const queue = createQueue('my-queue', {
  maxRetries: 5,                    // Max retry attempts
  enableDeadLetterQueue: true,      // Enable DLQ
  defaultRetryDelay: 10,            // Default retry delay in seconds
});
```

## Message Processing

```typescript
const batch = queue.createMessageBatch();

for (const message of batch.messages) {
  try {
    await processMessage(message.body);
    message.ack();
  } catch (error) {
    // Retry with exponential backoff
    message.retry({ delaySeconds: Math.pow(2, message.attempts) });
  }
}

// Or acknowledge/retry all at once
batch.ackAll();
batch.retryAll({ delaySeconds: 60 });
```

## Dead Letter Queue

Messages that exceed max retries are moved to the dead letter queue:

```typescript
const queue = createQueue('my-queue', {
  maxRetries: 3,
  enableDeadLetterQueue: true,
});

// Get DLQ entries
const dlq = queue.getDeadLetterQueue();
console.log(`${dlq.size} messages in DLQ`);

// Inspect failed messages
for (const entry of dlq.entries) {
  console.log({
    originalId: entry.originalId,
    body: entry.body,
    attempts: entry.attempts,
    failedAt: entry.failedAt,
    reason: entry.reason,
  });
}

// Drain messages for reprocessing
const failed = dlq.drain(10);

// Clear the DLQ
dlq.clear();
```

## Queue Statistics

```typescript
const stats = queue.getStats();
console.log({
  total: stats.total,           // Total messages
  pending: stats.pending,       // Ready for processing
  acknowledged: stats.acknowledged,
  delayed: stats.delayed,       // Waiting for delay
  deadLetterQueueSize: stats.deadLetterQueueSize,
});
```

## Batch Operations

Send multiple messages efficiently:

```typescript
await queue.sendBatch([
  { body: { task: 'resize', imageId: '1' } },
  { body: { task: 'resize', imageId: '2' }, delaySeconds: 10 },
  { body: { task: 'resize', imageId: '3' }, contentType: 'json' },
], {
  delaySeconds: 5,  // Default delay for all messages
});
```

## Message Limits

- Maximum message size: 128KB
- Maximum batch size: 100 messages
- Maximum delay: 12 hours (43200 seconds)

## Documentation

For full documentation, visit [openflare.dev/docs/queues](https://openflare.dev/docs/queues).

## License

MIT
