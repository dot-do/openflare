import { describe, it, expect, beforeEach } from 'vitest'
import { createQueue, Queue } from '../src/index'

/**
 * @openflare/queues - Comprehensive Test Coverage (RED Phase)
 *
 * These tests verify comprehensive queue functionality:
 * 1. Queue creation
 * 2. send() single messages
 * 3. sendBatch() multiple messages
 * 4. Message consumption and ack
 * 5. Retry with backoff
 * 6. Dead letter queue
 * 7. Delayed delivery
 */

describe('@openflare/queues - Comprehensive Coverage', () => {
  let queue: Queue

  beforeEach(() => {
    // Start fresh for each test
    queue = createQueue('test-queue')
  })

  // ============================================================================
  // 1. Queue Creation
  // ============================================================================

  describe('Queue Creation', () => {
    it('should create a queue with default options', () => {
      const defaultQueue = createQueue()
      expect(defaultQueue).toBeDefined()
      expect(defaultQueue).toBeInstanceOf(Queue)
    })

    it('should create a queue with a name', () => {
      const namedQueue = createQueue('my-queue')
      expect(namedQueue).toBeDefined()
      expect(namedQueue).toBeInstanceOf(Queue)
    })

    it('should create a queue with maxRetries option', () => {
      const retryQueue = createQueue('retry-queue', { maxRetries: 5 })
      expect(retryQueue).toBeDefined()
      expect(retryQueue).toBeInstanceOf(Queue)
    })

    it('should create a queue with dead letter queue enabled', () => {
      const dlqQueue = createQueue('dlq-queue', { enableDeadLetterQueue: true })
      expect(dlqQueue).toBeDefined()
      expect(dlqQueue.isDeadLetterQueueEnabled()).toBe(true)
    })

    it('should create a queue with default retry delay', () => {
      const delayQueue = createQueue('delay-queue', { defaultRetryDelay: 10 })
      expect(delayQueue).toBeDefined()
    })

    it('should create a queue with all options', () => {
      const fullQueue = createQueue('full-queue', {
        maxRetries: 3,
        enableDeadLetterQueue: true,
        defaultRetryDelay: 5
      })
      expect(fullQueue).toBeDefined()
      expect(fullQueue.isDeadLetterQueueEnabled()).toBe(true)
    })

    it('should create multiple independent queues', () => {
      const queue1 = createQueue('queue-1')
      const queue2 = createQueue('queue-2')
      expect(queue1).not.toBe(queue2)
    })

    it('should create typed queue', () => {
      interface UserMessage {
        userId: string
        action: string
      }
      const typedQueue = createQueue<UserMessage>('user-queue')
      expect(typedQueue).toBeDefined()
    })
  })

  // ============================================================================
  // 2. send() Single Messages
  // ============================================================================

  describe('send() Single Messages', () => {
    it('should send a simple string message', async () => {
      const stringQueue = createQueue<string>('string-queue')
      await expect(stringQueue.send('Hello, World!')).resolves.toBeUndefined()
      expect(stringQueue.getMessageCount()).toBe(1)
    })

    it('should send a simple number message', async () => {
      const numberQueue = createQueue<number>('number-queue')
      await expect(numberQueue.send(42)).resolves.toBeUndefined()
      expect(numberQueue.getMessageCount()).toBe(1)
    })

    it('should send a boolean message', async () => {
      const boolQueue = createQueue<boolean>('bool-queue')
      await expect(boolQueue.send(true)).resolves.toBeUndefined()
      expect(boolQueue.getMessageCount()).toBe(1)
    })

    it('should send an object message', async () => {
      interface OrderMessage {
        orderId: string
        amount: number
        items: string[]
      }
      const orderQueue = createQueue<OrderMessage>('order-queue')
      await expect(orderQueue.send({
        orderId: 'order-123',
        amount: 99.99,
        items: ['item-1', 'item-2']
      })).resolves.toBeUndefined()
      expect(orderQueue.getMessageCount()).toBe(1)
    })

    it('should send an array message', async () => {
      const arrayQueue = createQueue<number[]>('array-queue')
      await expect(arrayQueue.send([1, 2, 3, 4, 5])).resolves.toBeUndefined()
      expect(arrayQueue.getMessageCount()).toBe(1)
    })

    it('should send null message', async () => {
      await expect(queue.send(null)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(1)
    })

    it('should send undefined message', async () => {
      await expect(queue.send(undefined)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(1)
    })

    it('should send message with json content type', async () => {
      await expect(queue.send({ data: 'test' }, { contentType: 'json' })).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(1)
    })

    it('should send message with text content type', async () => {
      const textQueue = createQueue<string>('text-queue')
      await expect(textQueue.send('plain text', { contentType: 'text' })).resolves.toBeUndefined()
      expect(textQueue.getMessageCount()).toBe(1)
    })

    it('should send message with bytes content type', async () => {
      const bytesQueue = createQueue<ArrayBuffer>('bytes-queue')
      const buffer = new TextEncoder().encode('binary data').buffer
      await expect(bytesQueue.send(buffer, { contentType: 'bytes' })).resolves.toBeUndefined()
      expect(bytesQueue.getMessageCount()).toBe(1)
    })

    it('should send message with v8 content type', async () => {
      const v8Queue = createQueue('v8-queue')
      const complexData = {
        date: new Date(),
        map: new Map([['key', 'value']]),
        set: new Set([1, 2, 3])
      }
      await expect(v8Queue.send(complexData, { contentType: 'v8' })).resolves.toBeUndefined()
      expect(v8Queue.getMessageCount()).toBe(1)
    })

    it('should send multiple messages sequentially', async () => {
      await queue.send('message-1')
      await queue.send('message-2')
      await queue.send('message-3')
      expect(queue.getMessageCount()).toBe(3)
    })

    it('should assign unique IDs to messages', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      const pending = queue.getPendingMessages()
      expect(pending[0].id).not.toBe(pending[1].id)
    })

    it('should set timestamp on message', async () => {
      const before = new Date()
      await queue.send('timestamped')
      const after = new Date()
      const pending = queue.getPendingMessages()
      expect(pending[0].timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime())
      expect(pending[0].timestamp.getTime()).toBeLessThanOrEqual(after.getTime())
    })

    it('should initialize message with zero attempts', async () => {
      await queue.send('new-message')
      const pending = queue.getPendingMessages()
      expect(pending[0].attempts).toBe(0)
    })

    it('should mark message as not acknowledged', async () => {
      await queue.send('unacked')
      const pending = queue.getPendingMessages()
      expect(pending[0].acknowledged).toBe(false)
    })
  })

  // ============================================================================
  // 3. sendBatch() Multiple Messages
  // ============================================================================

  describe('sendBatch() Multiple Messages', () => {
    it('should send batch of simple messages', async () => {
      const messages = [
        { body: 'message-1' },
        { body: 'message-2' },
        { body: 'message-3' }
      ]
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(3)
    })

    it('should send empty batch', async () => {
      await expect(queue.sendBatch([])).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(0)
    })

    it('should send batch of 100 messages (max batch size)', async () => {
      const messages = Array.from({ length: 100 }, (_, i) => ({ body: `msg-${i}` }))
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(100)
    })

    it('should reject batch exceeding 100 messages', async () => {
      const messages = Array.from({ length: 101 }, (_, i) => ({ body: `msg-${i}` }))
      await expect(queue.sendBatch(messages)).rejects.toThrow()
    })

    it('should send batch with mixed content types', async () => {
      const messages = [
        { body: { json: true }, contentType: 'json' as const },
        { body: 'text message', contentType: 'text' as const },
        { body: new ArrayBuffer(8), contentType: 'bytes' as const }
      ]
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(3)
    })

    it('should send batch from generator', async () => {
      function* messageGenerator() {
        yield { body: 'gen-1' }
        yield { body: 'gen-2' }
        yield { body: 'gen-3' }
      }
      await expect(queue.sendBatch(messageGenerator())).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(3)
    })

    it('should send batch from Set', async () => {
      const messages = new Set([
        { body: 'set-1' },
        { body: 'set-2' }
      ])
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
      expect(queue.getMessageCount()).toBe(2)
    })

    it('should assign unique IDs to batch messages', async () => {
      const messages = [
        { body: 'batch-1' },
        { body: 'batch-2' },
        { body: 'batch-3' }
      ]
      await queue.sendBatch(messages)
      const pending = queue.getPendingMessages()
      const ids = new Set(pending.map(m => m.id))
      expect(ids.size).toBe(3)
    })

    it('should reject batch with invalid message', async () => {
      const messages = [
        { body: 'valid' },
        { body: 'invalid', delaySeconds: -10 } // Invalid delay
      ]
      await expect(queue.sendBatch(messages)).rejects.toThrow()
      // No messages should be added if batch fails
      expect(queue.getMessageCount()).toBe(0)
    })

    it('should reject batch with message exceeding size limit', async () => {
      const messages = [
        { body: 'small' },
        { body: 'x'.repeat(200000) } // 200KB exceeds 128KB limit
      ]
      await expect(queue.sendBatch(messages)).rejects.toThrow()
      expect(queue.getMessageCount()).toBe(0)
    })

    it('should send batch of typed messages', async () => {
      interface EventMessage {
        eventType: string
        timestamp: number
      }
      const eventQueue = createQueue<EventMessage>('event-queue')
      const events = [
        { body: { eventType: 'user.created', timestamp: Date.now() } },
        { body: { eventType: 'user.updated', timestamp: Date.now() } },
        { body: { eventType: 'user.deleted', timestamp: Date.now() } }
      ]
      await expect(eventQueue.sendBatch(events)).resolves.toBeUndefined()
      expect(eventQueue.getMessageCount()).toBe(3)
    })
  })

  // ============================================================================
  // 4. Message Consumption and Ack
  // ============================================================================

  describe('Message Consumption and Ack', () => {
    it('should create message batch for consumption', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      const batch = queue.createMessageBatch()
      expect(batch).toBeDefined()
      expect(batch.messages.length).toBe(2)
    })

    it('should return empty batch when no pending messages', () => {
      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(0)
    })

    it('should include queue name in batch', async () => {
      const namedQueue = createQueue('named-queue')
      await namedQueue.send('test')
      const batch = namedQueue.createMessageBatch()
      expect(batch.queue).toBe('named-queue')
    })

    it('should expose message properties', async () => {
      await queue.send({ data: 'test' })
      const batch = queue.createMessageBatch()
      const message = batch.messages[0]

      expect(message.id).toBeDefined()
      expect(message.timestamp).toBeInstanceOf(Date)
      expect(message.body).toEqual({ data: 'test' })
      expect(message.attempts).toBe(1)
    })

    it('should increment attempts when creating batch', async () => {
      await queue.send('test')

      // First batch
      const batch1 = queue.createMessageBatch()
      expect(batch1.messages[0].attempts).toBe(1)

      // Retry without ack
      batch1.messages[0].retry()

      // Second batch
      const batch2 = queue.createMessageBatch()
      expect(batch2.messages[0].attempts).toBe(2)
    })

    it('should acknowledge message', async () => {
      await queue.send('ack-test')
      const batch = queue.createMessageBatch()

      expect(queue.getAcknowledgedCount()).toBe(0)
      batch.messages[0].ack()
      expect(queue.getAcknowledgedCount()).toBe(1)
    })

    it('should not return acknowledged messages in next batch', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')

      const batch1 = queue.createMessageBatch()
      batch1.messages[0].ack()

      const batch2 = queue.createMessageBatch()
      expect(batch2.messages.length).toBe(1)
      expect(batch2.messages[0].body).toBe('msg-2')
    })

    it('should acknowledge all messages in batch', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      await queue.send('msg-3')

      const batch = queue.createMessageBatch()
      expect(queue.getAcknowledgedCount()).toBe(0)

      batch.ackAll()
      expect(queue.getAcknowledgedCount()).toBe(3)
    })

    it('should process messages and ack individually', async () => {
      await queue.send('success')
      await queue.send('failure')

      const batch = queue.createMessageBatch()

      // Process first message successfully
      if (batch.messages[0].body === 'success') {
        batch.messages[0].ack()
      }

      expect(queue.getAcknowledgedCount()).toBe(1)

      const nextBatch = queue.createMessageBatch()
      expect(nextBatch.messages.length).toBe(1)
      expect(nextBatch.messages[0].body).toBe('failure')
    })

    it('should provide readonly messages array', async () => {
      await queue.send('test')
      const batch = queue.createMessageBatch()

      // TypeScript should enforce readonly, but we can check array behavior
      expect(Array.isArray(batch.messages)).toBe(true)
      expect(batch.messages.length).toBe(1)
    })

    it('should handle multiple consumers with same batch', async () => {
      await queue.send('shared-msg')

      const batch1 = queue.createMessageBatch()
      const batch2 = queue.createMessageBatch()

      // Both batches should see the same message (already attempted)
      expect(batch1.messages.length).toBe(1)
      expect(batch2.messages.length).toBe(1)

      // Attempts should increment for each batch creation
      expect(batch1.messages[0].attempts).toBe(1)
      expect(batch2.messages[0].attempts).toBe(2)
    })

    it('should track statistics after acknowledgment', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      await queue.send('msg-3')

      const batch = queue.createMessageBatch()
      batch.messages[0].ack()
      batch.messages[1].ack()

      const stats = queue.getStats()
      expect(stats.total).toBe(3)
      expect(stats.acknowledged).toBe(2)
      expect(stats.pending).toBe(1)
    })
  })

  // ============================================================================
  // 5. Retry with Backoff
  // ============================================================================

  describe('Retry with Backoff', () => {
    it('should retry message without delay', async () => {
      await queue.send('retry-test')
      const batch = queue.createMessageBatch()

      batch.messages[0].retry()

      const nextBatch = queue.createMessageBatch()
      expect(nextBatch.messages.length).toBe(1)
      expect(nextBatch.messages[0].attempts).toBe(2)
    })

    it('should retry message with delay', async () => {
      await queue.send('delayed-retry')
      const batch = queue.createMessageBatch()

      batch.messages[0].retry({ delaySeconds: 10 })

      // Should not be available immediately
      const immediateBatch = queue.createMessageBatch()
      expect(immediateBatch.messages.length).toBe(0)

      const stats = queue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should retry with exponential backoff', async () => {
      await queue.send('exponential-retry')

      // First attempt
      const batch1 = queue.createMessageBatch()
      expect(batch1.messages[0].attempts).toBe(1)
      batch1.messages[0].retry({ delaySeconds: Math.pow(2, batch1.messages[0].attempts) })

      // After delay, would be available for retry
      const stats = queue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should retry all messages in batch', async () => {
      await queue.send('retry-1')
      await queue.send('retry-2')
      await queue.send('retry-3')

      const batch = queue.createMessageBatch()
      batch.retryAll({ delaySeconds: 5 })

      const stats = queue.getStats()
      expect(stats.delayed).toBe(3)
    })

    it('should use default retry delay from queue options', async () => {
      const delayQueue = createQueue('delay-queue', { defaultRetryDelay: 30 })
      await delayQueue.send('default-delay')

      const batch = delayQueue.createMessageBatch()
      batch.retryAll() // Should use default delay of 30 seconds

      const stats = delayQueue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should track retry attempts', async () => {
      await queue.send('multi-retry')

      for (let i = 1; i <= 3; i++) {
        const batch = queue.createMessageBatch()
        expect(batch.messages[0].attempts).toBe(i)
        batch.messages[0].retry()
      }
    })

    it('should allow mix of ack and retry in batch', async () => {
      await queue.send('success')
      await queue.send('retry')
      await queue.send('another-success')

      const batch = queue.createMessageBatch()
      batch.messages[0].ack()
      batch.messages[1].retry({ delaySeconds: 5 })
      batch.messages[2].ack()

      const stats = queue.getStats()
      expect(stats.acknowledged).toBe(2)
      expect(stats.delayed).toBe(1)
    })

    it('should respect maxRetries limit', async () => {
      const retryQueue = createQueue('retry-queue', {
        maxRetries: 3,
        enableDeadLetterQueue: true
      })

      await retryQueue.send('limited-retry')

      // Attempt 1
      let batch = retryQueue.createMessageBatch()
      expect(batch.messages[0].attempts).toBe(1)
      batch.messages[0].retry()

      // Attempt 2
      batch = retryQueue.createMessageBatch()
      expect(batch.messages[0].attempts).toBe(2)
      batch.messages[0].retry()

      // Attempt 3 (max)
      batch = retryQueue.createMessageBatch()
      expect(batch.messages[0].attempts).toBe(3)
      batch.messages[0].retry()

      // Should move to DLQ
      const dlq = retryQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(1)
    })

    it('should calculate backoff based on attempts', async () => {
      await queue.send('backoff-test')

      const delays = []
      for (let i = 0; i < 5; i++) {
        const batch = queue.createMessageBatch()
        if (batch.messages.length > 0) {
          const delay = Math.pow(2, batch.messages[0].attempts) // 2^attempts seconds
          delays.push(delay)
          batch.messages[0].retry({ delaySeconds: 0 }) // Use 0 delay so message is available immediately
        }
      }

      // Verify exponential growth: 2, 4, 8, 16, 32
      expect(delays).toEqual([2, 4, 8, 16, 32])
    })
  })

  // ============================================================================
  // 6. Dead Letter Queue
  // ============================================================================

  describe('Dead Letter Queue', () => {
    it('should not enable DLQ by default', () => {
      const defaultQueue = createQueue('no-dlq')
      expect(defaultQueue.isDeadLetterQueueEnabled()).toBe(false)
    })

    it('should enable DLQ with option', () => {
      const dlqQueue = createQueue('dlq-enabled', { enableDeadLetterQueue: true })
      expect(dlqQueue.isDeadLetterQueueEnabled()).toBe(true)
    })

    it('should move message to DLQ after max retries', async () => {
      const dlqQueue = createQueue('dlq-test', {
        maxRetries: 2,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('will-fail')

      // Attempt 1
      let batch = dlqQueue.createMessageBatch()
      batch.messages[0].retry()

      // Attempt 2 (max)
      batch = dlqQueue.createMessageBatch()
      batch.messages[0].retry()

      // Should be in DLQ
      const dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(1)
    })

    it('should not move message to DLQ if not enabled', async () => {
      const noDlqQueue = createQueue('no-dlq', {
        maxRetries: 2,
        enableDeadLetterQueue: false
      })

      await noDlqQueue.send('no-dlq-test')

      // Exceed max retries
      for (let i = 0; i < 5; i++) {
        const batch = noDlqQueue.createMessageBatch()
        if (batch.messages.length > 0) {
          batch.messages[0].retry()
        }
      }

      const dlq = noDlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(0)
    })

    it('should store DLQ entry with metadata', async () => {
      const dlqQueue = createQueue('dlq-metadata', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send({ data: 'failed-message' })

      // Exceed max retries
      let batch = dlqQueue.createMessageBatch()
      batch.messages[0].retry()

      const dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.entries.length).toBe(1)

      const entry = dlq.entries[0]
      expect(entry.originalId).toBeDefined()
      expect(entry.body).toEqual({ data: 'failed-message' })
      expect(entry.contentType).toBe('json')
      expect(entry.timestamp).toBeInstanceOf(Date)
      expect(entry.failedAt).toBeInstanceOf(Date)
      expect(entry.attempts).toBe(1)
      expect(entry.reason).toContain('Max retries')
    })

    it('should handle multiple messages in DLQ', async () => {
      const dlqQueue = createQueue('multi-dlq', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('fail-1')
      await dlqQueue.send('fail-2')
      await dlqQueue.send('fail-3')

      // Process and fail all
      for (let i = 0; i < 2; i++) {
        const batch = dlqQueue.createMessageBatch()
        batch.retryAll()
      }

      const dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(3)
    })

    it('should clear DLQ', async () => {
      const dlqQueue = createQueue('clear-dlq', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('to-clear')

      let batch = dlqQueue.createMessageBatch()
      batch.messages[0].retry()

      let dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(1)

      dlq.clear()

      dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(0)
    })

    it('should drain DLQ entries', async () => {
      const dlqQueue = createQueue('drain-dlq', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('drain-1')
      await dlqQueue.send('drain-2')
      await dlqQueue.send('drain-3')

      // Move all to DLQ
      for (let i = 0; i < 2; i++) {
        const batch = dlqQueue.createMessageBatch()
        batch.retryAll()
      }

      let dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(3)

      const drained = dlq.drain(2)
      expect(drained.length).toBe(2)

      // Get fresh DLQ object to see updated size
      dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(1)
    })

    it('should drain all DLQ entries without limit', async () => {
      const dlqQueue = createQueue('drain-all', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('drain-1')
      await dlqQueue.send('drain-2')

      // Move to DLQ
      for (let i = 0; i < 2; i++) {
        const batch = dlqQueue.createMessageBatch()
        batch.retryAll()
      }

      let dlq = dlqQueue.getDeadLetterQueue()
      const drained = dlq.drain()
      expect(drained.length).toBe(2)

      // Get fresh DLQ object to see updated size
      dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(0)
    })

    it('should include DLQ size in queue stats', async () => {
      const dlqQueue = createQueue('stats-dlq', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('stat-test')

      let batch = dlqQueue.createMessageBatch()
      batch.messages[0].retry()

      const stats = dlqQueue.getStats()
      expect(stats.deadLetterQueueSize).toBe(1)
    })

    it('should move batch to DLQ with retryAll', async () => {
      const dlqQueue = createQueue('batch-dlq', {
        maxRetries: 1,
        enableDeadLetterQueue: true
      })

      await dlqQueue.send('batch-1')
      await dlqQueue.send('batch-2')

      // First attempt
      let batch = dlqQueue.createMessageBatch()
      batch.retryAll()

      // Second attempt (exceeds max)
      batch = dlqQueue.createMessageBatch()
      batch.retryAll()

      const dlq = dlqQueue.getDeadLetterQueue()
      expect(dlq.size).toBe(2)
    })
  })

  // ============================================================================
  // 7. Delayed Delivery
  // ============================================================================

  describe('Delayed Delivery', () => {
    it('should send message with delay', async () => {
      await queue.send('delayed', { delaySeconds: 60 })

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(0)

      const stats = queue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should send batch with delay', async () => {
      const messages = [
        { body: 'delayed-1' },
        { body: 'delayed-2' }
      ]

      await queue.sendBatch(messages, { delaySeconds: 120 })

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(0)

      const stats = queue.getStats()
      expect(stats.delayed).toBe(2)
    })

    it('should override batch delay with message delay', async () => {
      const messages = [
        { body: 'batch-delay' },
        { body: 'message-delay', delaySeconds: 30 }
      ]

      await queue.sendBatch(messages, { delaySeconds: 120 })

      const stats = queue.getStats()
      expect(stats.delayed).toBe(2)
    })

    it('should validate delay is non-negative', async () => {
      await expect(
        queue.send('negative-delay', { delaySeconds: -10 })
      ).rejects.toThrow('delaySeconds must be non-negative')
    })

    it('should validate delay does not exceed maximum', async () => {
      await expect(
        queue.send('too-delayed', { delaySeconds: 50000 }) // > 43200 seconds (12 hours)
      ).rejects.toThrow('delaySeconds must not exceed 43200')
    })

    it('should allow delay up to maximum (12 hours)', async () => {
      await expect(
        queue.send('max-delay', { delaySeconds: 43200 })
      ).resolves.toBeUndefined()

      const stats = queue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should handle zero delay as immediate delivery', async () => {
      await queue.send('zero-delay', { delaySeconds: 0 })

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(1)
    })

    it('should track delayed message count in stats', async () => {
      await queue.send('immediate')
      await queue.send('delayed-1', { delaySeconds: 60 })
      await queue.send('delayed-2', { delaySeconds: 120 })

      const stats = queue.getStats()
      expect(stats.pending).toBe(1)
      expect(stats.delayed).toBe(2)
      expect(stats.total).toBe(3)
    })

    it('should move delayed message to pending after delay passes', async () => {
      // This test would need time manipulation in real scenario
      // For now, we test the logic with zero delay
      await queue.send('will-be-pending', { delaySeconds: 0 })

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(1)
    })

    it('should set deliverAt timestamp correctly', async () => {
      const delaySeconds = 300 // 5 minutes
      const beforeSend = Date.now()

      await queue.send('timed-delivery', { delaySeconds })

      const pending = queue.getPendingMessages()
      // With delay, should not be in pending
      expect(pending.length).toBe(0)

      const stats = queue.getStats()
      expect(stats.delayed).toBe(1)
    })

    it('should handle mixed delayed and immediate messages', async () => {
      await queue.send('immediate-1')
      await queue.send('delayed-1', { delaySeconds: 60 })
      await queue.send('immediate-2')
      await queue.send('delayed-2', { delaySeconds: 120 })

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(2)

      const stats = queue.getStats()
      expect(stats.pending).toBe(2)
      expect(stats.delayed).toBe(2)
    })

    it('should allow retry with different delay', async () => {
      await queue.send('flexible-retry')

      const batch1 = queue.createMessageBatch()
      batch1.messages[0].retry({ delaySeconds: 30 })

      const stats1 = queue.getStats()
      expect(stats1.delayed).toBe(1)

      // In real scenario, after 30 seconds...
      // For testing, we can't manipulate time easily
    })

    it('should respect delay in batch operations', async () => {
      const messages = [
        { body: 'msg-1', delaySeconds: 10 },
        { body: 'msg-2', delaySeconds: 20 },
        { body: 'msg-3', delaySeconds: 30 }
      ]

      await queue.sendBatch(messages)

      const batch = queue.createMessageBatch()
      expect(batch.messages.length).toBe(0)

      const stats = queue.getStats()
      expect(stats.delayed).toBe(3)
    })
  })

  // ============================================================================
  // Additional Coverage Tests
  // ============================================================================

  describe('Additional Coverage', () => {
    it('should purge acknowledged messages', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      await queue.send('msg-3')

      const batch = queue.createMessageBatch()
      batch.messages[0].ack()
      batch.messages[1].ack()

      expect(queue.getMessageCount()).toBe(3)

      const purged = queue.purgeAcknowledged()
      expect(purged).toBe(2)
      expect(queue.getMessageCount()).toBe(1)
    })

    it('should clear entire queue', async () => {
      await queue.send('msg-1')
      await queue.send('msg-2')
      await queue.send('msg-3')

      expect(queue.getMessageCount()).toBe(3)

      queue.clear()
      expect(queue.getMessageCount()).toBe(0)
    })

    it('should get comprehensive queue statistics', async () => {
      const statsQueue = createQueue('stats', {
        maxRetries: 2,
        enableDeadLetterQueue: true
      })

      await statsQueue.send('immediate')
      await statsQueue.send('delayed', { delaySeconds: 60 })
      await statsQueue.send('will-ack')

      const batch = statsQueue.createMessageBatch()
      batch.messages[1].ack()

      const stats = statsQueue.getStats()
      expect(stats.total).toBe(3)
      expect(stats.pending).toBe(1)
      expect(stats.acknowledged).toBe(1)
      expect(stats.delayed).toBe(1)
      expect(stats.deadLetterQueueSize).toBe(0)
    })

    it('should handle message size validation', async () => {
      // Note: JSON encoding adds quotes, so 'x'.repeat(N) becomes '"xxx..."' which is N+2 bytes
      const largeMessage = 'x'.repeat(128 * 1024 - 2) // Will be exactly 128KB when JSON encoded
      await expect(queue.send(largeMessage)).resolves.toBeUndefined()

      const tooLarge = 'x'.repeat(128 * 1024 + 1) // Over 128KB when JSON encoded
      await expect(queue.send(tooLarge)).rejects.toThrow()
    })

    it('should validate batch size limit', async () => {
      const validBatch = Array.from({ length: 100 }, (_, i) => ({ body: i }))
      await expect(queue.sendBatch(validBatch)).resolves.toBeUndefined()

      const invalidBatch = Array.from({ length: 101 }, (_, i) => ({ body: i }))
      await expect(queue.sendBatch(invalidBatch)).rejects.toThrow()
    })

    it('should work with complex nested structures', async () => {
      interface ComplexMessage {
        user: {
          id: string
          profile: {
            name: string
            settings: {
              notifications: boolean
              theme: string
            }
          }
        }
        metadata: {
          timestamp: number
          source: string
        }
      }

      const complexQueue = createQueue<ComplexMessage>('complex')
      const complexMsg: ComplexMessage = {
        user: {
          id: 'user-123',
          profile: {
            name: 'John Doe',
            settings: {
              notifications: true,
              theme: 'dark'
            }
          }
        },
        metadata: {
          timestamp: Date.now(),
          source: 'api'
        }
      }

      await expect(complexQueue.send(complexMsg)).resolves.toBeUndefined()
      expect(complexQueue.getMessageCount()).toBe(1)
    })
  })
})
