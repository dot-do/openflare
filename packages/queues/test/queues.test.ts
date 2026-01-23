import { describe, it, expect, beforeEach } from 'vitest'
import { createQueue, Queue, Message, MessageBatch, MessageSendRequest, MessageRetryOptions } from '../src/index'

/**
 * @openflare/queues - Tests for Queue interface compatibility
 *
 * These tests verify that our implementation matches the Cloudflare Queue interface:
 * - send(message, options?) - send a single message
 * - sendBatch(messages, options?) - send multiple messages
 */

describe('@openflare/queues - Queue Interface', () => {
  let queue: Queue

  beforeEach(() => {
    try {
      queue = createQueue()
    } catch {
      // Expected to fail in RED phase
    }
  })

  describe('send()', () => {
    it('should send a string message', async () => {
      queue = createQueue<string>()
      await expect(queue.send('hello world')).resolves.toBeUndefined()
    })

    it('should send a JSON object message', async () => {
      queue = createQueue<{ type: string; data: number }>()
      await expect(queue.send({ type: 'test', data: 42 })).resolves.toBeUndefined()
    })

    it('should send with explicit json contentType', async () => {
      queue = createQueue()
      await expect(
        queue.send({ key: 'value' }, { contentType: 'json' })
      ).resolves.toBeUndefined()
    })

    it('should send with text contentType', async () => {
      queue = createQueue<string>()
      await expect(
        queue.send('plain text message', { contentType: 'text' })
      ).resolves.toBeUndefined()
    })

    it('should send with bytes contentType', async () => {
      queue = createQueue<ArrayBuffer>()
      const data = new TextEncoder().encode('binary data').buffer
      await expect(
        queue.send(data, { contentType: 'bytes' })
      ).resolves.toBeUndefined()
    })

    it('should send with v8 contentType for complex objects', async () => {
      queue = createQueue()
      const complexData = {
        date: new Date(),
        map: new Map([['key', 'value']]),
        set: new Set([1, 2, 3])
      }
      await expect(
        queue.send(complexData, { contentType: 'v8' })
      ).resolves.toBeUndefined()
    })

    it('should send with delay', async () => {
      queue = createQueue()
      await expect(
        queue.send({ delayed: true }, { delaySeconds: 60 })
      ).resolves.toBeUndefined()
    })

    it('should reject invalid delay values', async () => {
      queue = createQueue()
      // Negative delay should fail
      await expect(
        queue.send({ invalid: true }, { delaySeconds: -1 })
      ).rejects.toThrow()
    })

    it('should handle null body', async () => {
      queue = createQueue()
      await expect(queue.send(null)).resolves.toBeUndefined()
    })

    it('should handle undefined body', async () => {
      queue = createQueue()
      await expect(queue.send(undefined)).resolves.toBeUndefined()
    })

    it('should handle large messages', async () => {
      queue = createQueue<string>()
      const largeMessage = 'x'.repeat(100000) // 100KB
      await expect(queue.send(largeMessage)).resolves.toBeUndefined()
    })

    it('should handle array body', async () => {
      queue = createQueue<number[]>()
      await expect(queue.send([1, 2, 3, 4, 5])).resolves.toBeUndefined()
    })

    it('should handle nested object body', async () => {
      queue = createQueue()
      const nested = {
        level1: {
          level2: {
            level3: {
              value: 'deep'
            }
          }
        }
      }
      await expect(queue.send(nested)).resolves.toBeUndefined()
    })
  })

  describe('sendBatch()', () => {
    it('should send multiple messages', async () => {
      queue = createQueue()
      const messages = [
        { body: 'message 1' },
        { body: 'message 2' },
        { body: 'message 3' }
      ]
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should send empty batch', async () => {
      queue = createQueue()
      await expect(queue.sendBatch([])).resolves.toBeUndefined()
    })

    it('should send batch with mixed content types', async () => {
      queue = createQueue()
      const messages = [
        { body: { json: true }, contentType: 'json' as const },
        { body: 'plain text', contentType: 'text' as const },
        { body: new ArrayBuffer(8), contentType: 'bytes' as const }
      ]
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should send batch with individual delays', async () => {
      queue = createQueue()
      const messages = [
        { body: 'immediate', delaySeconds: 0 },
        { body: 'delayed 30s', delaySeconds: 30 },
        { body: 'delayed 60s', delaySeconds: 60 }
      ]
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should apply batch-level delay to all messages', async () => {
      queue = createQueue()
      const messages = [
        { body: 'message 1' },
        { body: 'message 2' }
      ]
      await expect(
        queue.sendBatch(messages, { delaySeconds: 120 })
      ).resolves.toBeUndefined()
    })

    it('should prefer message-level delay over batch delay', async () => {
      queue = createQueue()
      const messages = [
        { body: 'uses batch delay' },
        { body: 'uses own delay', delaySeconds: 10 }
      ]
      await expect(
        queue.sendBatch(messages, { delaySeconds: 60 })
      ).resolves.toBeUndefined()
    })

    it('should handle large batches', async () => {
      queue = createQueue<number>()
      const messages = Array.from({ length: 100 }, (_, i) => ({ body: i }))
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should accept iterable messages', async () => {
      queue = createQueue()
      function* messageGenerator() {
        yield { body: 'generated 1' }
        yield { body: 'generated 2' }
        yield { body: 'generated 3' }
      }
      await expect(queue.sendBatch(messageGenerator())).resolves.toBeUndefined()
    })

    it('should accept Set of messages', async () => {
      queue = createQueue()
      const messages = new Set([
        { body: 'set message 1' },
        { body: 'set message 2' }
      ])
      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should reject if any message in batch is invalid', async () => {
      queue = createQueue()
      const messages = [
        { body: 'valid' },
        { body: 'invalid delay', delaySeconds: -100 }
      ]
      await expect(queue.sendBatch(messages)).rejects.toThrow()
    })
  })

  describe('Type safety', () => {
    it('should enforce typed queue bodies', async () => {
      interface OrderMessage {
        orderId: string
        items: { sku: string; quantity: number }[]
        total: number
      }

      const orderQueue = createQueue<OrderMessage>()
      const order: OrderMessage = {
        orderId: 'order-123',
        items: [
          { sku: 'ITEM-001', quantity: 2 },
          { sku: 'ITEM-002', quantity: 1 }
        ],
        total: 99.99
      }

      await expect(orderQueue.send(order)).resolves.toBeUndefined()
    })

    it('should support generic batch messages', async () => {
      interface EventMessage {
        eventType: string
        payload: Record<string, unknown>
        timestamp: number
      }

      const eventQueue = createQueue<EventMessage>()
      const events: MessageSendRequest<EventMessage>[] = [
        {
          body: {
            eventType: 'user.created',
            payload: { userId: '123' },
            timestamp: Date.now()
          }
        },
        {
          body: {
            eventType: 'user.updated',
            payload: { userId: '123', name: 'John' },
            timestamp: Date.now()
          }
        }
      ]

      await expect(eventQueue.sendBatch(events)).resolves.toBeUndefined()
    })
  })

  describe('Error handling', () => {
    it.skip('should throw on queue service unavailable', async () => {
      // NOTE: Skipped for in-memory implementation - service is always available
      queue = createQueue()
      // Simulate service unavailable
      await expect(queue.send({ test: true })).rejects.toThrow()
    })

    it('should throw on message too large', async () => {
      queue = createQueue<string>()
      // Cloudflare Queues has a 128KB limit per message
      const tooLarge = 'x'.repeat(200000) // 200KB
      await expect(queue.send(tooLarge)).rejects.toThrow()
    })

    it('should throw on batch too large', async () => {
      queue = createQueue<string>()
      // Cloudflare Queues has limits on batch size
      const tooManyMessages = Array.from({ length: 1000 }, (_, i) => ({
        body: `message-${i}`
      }))
      await expect(queue.sendBatch(tooManyMessages)).rejects.toThrow()
    })

    it('should throw on delay exceeding maximum', async () => {
      queue = createQueue()
      // Max delay is typically 12 hours (43200 seconds)
      await expect(
        queue.send({ test: true }, { delaySeconds: 100000 })
      ).rejects.toThrow()
    })
  })

  describe('Consumer-side Message interface', () => {
    // These tests verify the Message interface for consumers

    it('should have required message properties', () => {
      // Mock a received message
      const message: Message<{ data: string }> = {
        id: 'msg-abc123',
        timestamp: new Date(),
        body: { data: 'test' },
        attempts: 1,
        ack: () => {},
        retry: () => {}
      }

      expect(message.id).toBe('msg-abc123')
      expect(message.timestamp).toBeInstanceOf(Date)
      expect(message.body).toEqual({ data: 'test' })
      expect(message.attempts).toBe(1)
    })

    it('should support ack() to acknowledge message', () => {
      let acknowledged = false
      const message: Message = {
        id: 'msg-123',
        timestamp: new Date(),
        body: 'test',
        attempts: 1,
        ack: () => { acknowledged = true },
        retry: () => {}
      }

      message.ack()
      expect(acknowledged).toBe(true)
    })

    it('should support retry() to retry message', () => {
      let retried = false
      let retryDelay: number | undefined

      const message: Message = {
        id: 'msg-123',
        timestamp: new Date(),
        body: 'test',
        attempts: 1,
        ack: () => {},
        retry: (options) => {
          retried = true
          retryDelay = options?.delaySeconds
        }
      }

      message.retry({ delaySeconds: 30 })
      expect(retried).toBe(true)
      expect(retryDelay).toBe(30)
    })
  })

  describe('Consumer-side MessageBatch interface', () => {
    it('should have required batch properties', () => {
      const batch: MessageBatch<string> = {
        queue: 'my-queue',
        messages: [
          {
            id: 'msg-1',
            timestamp: new Date(),
            body: 'message 1',
            attempts: 1,
            ack: () => {},
            retry: () => {}
          },
          {
            id: 'msg-2',
            timestamp: new Date(),
            body: 'message 2',
            attempts: 1,
            ack: () => {},
            retry: () => {}
          }
        ],
        ackAll: () => {},
        retryAll: () => {}
      }

      expect(batch.queue).toBe('my-queue')
      expect(batch.messages.length).toBe(2)
    })

    it('should support ackAll() to acknowledge all messages', () => {
      let allAcked = false
      const batch: MessageBatch = {
        queue: 'test-queue',
        messages: [],
        ackAll: () => { allAcked = true },
        retryAll: () => {}
      }

      batch.ackAll()
      expect(allAcked).toBe(true)
    })

    it('should support retryAll() with delay options', () => {
      let allRetried = false
      let batchRetryDelay: number | undefined

      const batch: MessageBatch = {
        queue: 'test-queue',
        messages: [],
        ackAll: () => {},
        retryAll: (options) => {
          allRetried = true
          batchRetryDelay = options?.delaySeconds
        }
      }

      batch.retryAll({ delaySeconds: 60 })
      expect(allRetried).toBe(true)
      expect(batchRetryDelay).toBe(60)
    })
  })
})
