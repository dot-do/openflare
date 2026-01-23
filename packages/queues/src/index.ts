/**
 * @openflare/queues - Portable message queue implementation
 *
 * Provides a Cloudflare Queues-compatible message queue system for asynchronous task processing,
 * with support for retries, dead letter queues, and batch operations.
 *
 * @example Basic queue operations
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * // Create a queue
 * const queue = createQueue('email-queue');
 *
 * // Send a message
 * await queue.send({
 *   to: 'user@example.com',
 *   subject: 'Welcome!',
 *   body: 'Thanks for signing up'
 * });
 *
 * // Process messages
 * const batch = queue.createMessageBatch();
 * for (const message of batch.messages) {
 *   console.log('Processing:', message.body);
 *
 *   try {
 *     await sendEmail(message.body);
 *     message.ack(); // Acknowledge successful processing
 *   } catch (error) {
 *     message.retry({ delaySeconds: 30 }); // Retry after 30 seconds
 *   }
 * }
 * ```
 *
 * @example Queue with retries and dead letter queue
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * // Create queue with DLQ enabled
 * const queue = createQueue('webhook-notifications', {
 *   maxRetries: 3,
 *   enableDeadLetterQueue: true,
 *   defaultRetryDelay: 5
 * });
 *
 * // Send messages
 * await queue.send({
 *   url: 'https://example.com/webhook',
 *   data: { event: 'user.created', userId: 123 }
 * });
 *
 * // Process with automatic retry
 * const batch = queue.createMessageBatch();
 * for (const message of batch.messages) {
 *   try {
 *     await fetch(message.body.url, {
 *       method: 'POST',
 *       body: JSON.stringify(message.body.data)
 *     });
 *     message.ack();
 *   } catch (error) {
 *     // Auto-retry with exponential backoff
 *     message.retry({ delaySeconds: Math.pow(2, message.attempts) });
 *   }
 * }
 *
 * // Check dead letter queue for failed messages
 * const dlq = queue.getDeadLetterQueue();
 * if (dlq.size > 0) {
 *   console.log(`${dlq.size} messages in DLQ`);
 *   for (const entry of dlq.entries) {
 *     console.log(`Failed after ${entry.attempts} attempts:`, entry.body);
 *   }
 * }
 * ```
 *
 * @example Batch operations for high throughput
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * const queue = createQueue('analytics-events');
 *
 * // Send multiple messages efficiently
 * const events = [
 *   { body: { type: 'page_view', page: '/home' } },
 *   { body: { type: 'click', element: 'button' } },
 *   { body: { type: 'form_submit', form: 'contact' } }
 * ];
 *
 * await queue.sendBatch(events);
 *
 * // Process entire batch
 * const batch = queue.createMessageBatch();
 * console.log(`Processing ${batch.messages.length} events`);
 *
 * // Batch acknowledge all messages
 * batch.ackAll();
 * ```
 *
 * @example Delayed message delivery
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * const queue = createQueue('scheduled-tasks');
 *
 * // Send message with delay (deliver in 1 hour)
 * await queue.send(
 *   { task: 'send_reminder', userId: 123 },
 *   { delaySeconds: 3600 }
 * );
 *
 * // Send batch with common delay
 * await queue.sendBatch(
 *   [
 *     { body: { task: 'cleanup', resource: 'temp-files' } },
 *     { body: { task: 'backup', database: 'main' } }
 *   ],
 *   { delaySeconds: 7200 } // 2 hours
 * );
 * ```
 *
 * @example Queue monitoring and management
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * const queue = createQueue('processing-queue');
 *
 * // Get queue statistics
 * const stats = queue.getStats();
 * console.log(`Total: ${stats.total}`);
 * console.log(`Pending: ${stats.pending}`);
 * console.log(`Acknowledged: ${stats.acknowledged}`);
 * console.log(`Delayed: ${stats.delayed}`);
 * console.log(`DLQ Size: ${stats.deadLetterQueueSize}`);
 *
 * // Purge acknowledged messages to free memory
 * const purged = queue.purgeAcknowledged();
 * console.log(`Purged ${purged} acknowledged messages`);
 *
 * // Clear entire queue (testing/maintenance)
 * queue.clear();
 * ```
 *
 * @example Integration with Workers
 * ```typescript
 * import { createQueue } from '@openflare/queues';
 *
 * interface Env {
 *   EMAIL_QUEUE: Queue;
 * }
 *
 * export default {
 *   async fetch(request: Request, env: Env) {
 *     // Queue email for async processing
 *     await env.EMAIL_QUEUE.send({
 *       to: 'user@example.com',
 *       template: 'welcome'
 *     });
 *
 *     return new Response('Email queued');
 *   },
 *
 *   async queue(batch: MessageBatch, env: Env) {
 *     // Process queue messages
 *     for (const message of batch.messages) {
 *       await sendEmail(message.body);
 *       message.ack();
 *     }
 *   }
 * };
 * ```
 *
 * @packageDocumentation
 */

import { randomUUID } from 'crypto'

/**
 * Queue content types
 */
export type QueueContentType = 'json' | 'text' | 'bytes' | 'v8'

/**
 * Options for sending a message
 */
export interface QueueSendOptions {
  contentType?: QueueContentType
  delaySeconds?: number
}

/**
 * Options for sending a batch
 */
export interface QueueSendBatchOptions {
  delaySeconds?: number
}

/**
 * Message send request for batch operations
 */
export interface MessageSendRequest<Body = unknown> {
  body: Body
  contentType?: QueueContentType
  delaySeconds?: number
}

/**
 * Message retry options
 */
export interface MessageRetryOptions {
  delaySeconds?: number
}

/**
 * Message interface for consumers
 */
export interface Message<Body = unknown> {
  readonly id: string
  readonly timestamp: Date
  readonly body: Body
  readonly attempts: number

  ack(): void
  retry(options?: MessageRetryOptions): void
}

/**
 * Message batch interface for consumers
 */
export interface MessageBatch<Body = unknown> {
  readonly queue: string
  readonly messages: readonly Message<Body>[]

  ackAll(): void
  retryAll(options?: MessageRetryOptions): void
}

/**
 * Internal message storage
 */
interface InternalMessage<Body = unknown> {
  id: string
  body: Body
  contentType: QueueContentType
  timestamp: Date
  deliverAt: Date
  attempts: number
  acknowledged: boolean
  maxRetries: number
}

/**
 * Dead letter queue entry
 */
interface DeadLetterEntry<Body = unknown> {
  originalId: string
  body: Body
  contentType: QueueContentType
  timestamp: Date
  failedAt: Date
  attempts: number
  reason: string
}

/**
 * Logger interface for queue operations
 */
export interface QueueLogger {
  debug(message: string, data?: Record<string, unknown>): void
  info(message: string, data?: Record<string, unknown>): void
  warn(message: string, data?: Record<string, unknown>): void
  error(message: string, data?: Record<string, unknown>): void
}

/**
 * Default logger that outputs structured JSON to console
 */
const defaultQueueLogger: QueueLogger = {
  debug: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'debug', service: 'openflare-queues', message, ...data })),
  info: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', service: 'openflare-queues', message, ...data })),
  warn: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'warn', service: 'openflare-queues', message, ...data })),
  error: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', service: 'openflare-queues', message, ...data })),
}

/**
 * Queue configuration options
 */
export interface QueueOptions {
  /** Maximum retries before sending to dead letter queue (default: 3) */
  maxRetries?: number
  /** Enable dead letter queue (default: false) */
  enableDeadLetterQueue?: boolean
  /** Default delay in seconds for retries (default: 0) */
  defaultRetryDelay?: number
  /** Maximum message size in bytes (default: 128KB) */
  maxMessageSize?: number
  /** Maximum number of messages in a batch (default: 100) */
  maxBatchSize?: number
  /** Maximum total size of a batch in bytes (default: 256KB) */
  maxBatchTotalSize?: number
  /** Warn threshold in KB for large messages (default: 100KB) */
  warnThresholdKB?: number
  /** Disable size warnings (default: false) */
  disableSizeWarnings?: boolean
  /** Logger for queue operations. Uses structured JSON logging by default. */
  logger?: QueueLogger
}

/**
 * Maximum message size in bytes (128KB)
 */
const MAX_MESSAGE_SIZE = 128 * 1024

/**
 * Maximum batch size (100 messages)
 */
const MAX_BATCH_SIZE = 100

/**
 * Maximum delay in seconds (12 hours)
 */
const MAX_DELAY_SECONDS = 43200

// ============================================================================
// Message Validator
// ============================================================================

/**
 * MessageValidator handles validation of messages and batches
 */
class MessageValidator {
  private maxMessageSize: number
  private maxBatchSize: number
  private maxBatchTotalSize: number
  private warnThreshold: number
  private disableWarnings: boolean
  private logger: QueueLogger

  constructor(options?: QueueOptions) {
    this.maxMessageSize = options?.maxMessageSize ?? MAX_MESSAGE_SIZE
    this.maxBatchSize = options?.maxBatchSize ?? MAX_BATCH_SIZE
    this.maxBatchTotalSize = options?.maxBatchTotalSize ?? (256 * 1024)
    this.warnThreshold = (options?.warnThresholdKB ?? 100) * 1024
    this.disableWarnings = options?.disableSizeWarnings ?? false
    this.logger = options?.logger ?? defaultQueueLogger
  }

  /**
   * Calculate the size of a message body in bytes
   */
  getMessageSize(body: unknown, contentType: QueueContentType): number {
    if (body === null || body === undefined) {
      return 0
    }

    switch (contentType) {
      case 'text':
        return new TextEncoder().encode(String(body)).length
      case 'bytes':
        if (body instanceof ArrayBuffer) {
          return body.byteLength
        }
        return 0
      case 'json':
        // For strings, measure the string content itself, not JSON serialized
        if (typeof body === 'string') {
          return new TextEncoder().encode(body).length
        }
        return new TextEncoder().encode(JSON.stringify(body)).length
      case 'v8':
        // For v8 serialization, approximate size by converting special types
        // In real implementation, this would use v8.serialize()
        if (typeof body === 'string') {
          return new TextEncoder().encode(body).length
        }
        return this.approximateV8Size(body)
      default:
        return new TextEncoder().encode(JSON.stringify(body)).length
    }
  }

  /**
   * Approximate v8 serialization size
   * Handles Map, Set, Date, and other special types
   */
  private approximateV8Size(body: unknown): number {
    // Convert Maps and Sets to arrays for size calculation
    const normalized = this.normalizeForSizeCalculation(body)
    return new TextEncoder().encode(JSON.stringify(normalized)).length
  }

  /**
   * Normalize objects for size calculation
   * Converts Map, Set, Date to serializable forms
   */
  private normalizeForSizeCalculation(obj: unknown): unknown {
    if (obj === null || obj === undefined) {
      return obj
    }

    if (obj instanceof Map) {
      const result: Record<string, unknown> = {}
      for (const [key, value] of obj.entries()) {
        result[String(key)] = this.normalizeForSizeCalculation(value)
      }
      return result
    }

    if (obj instanceof Set) {
      return Array.from(obj).map(item => this.normalizeForSizeCalculation(item))
    }

    if (obj instanceof Date) {
      return obj.toISOString()
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.normalizeForSizeCalculation(item))
    }

    if (typeof obj === 'object') {
      const result: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(obj)) {
        result[key] = this.normalizeForSizeCalculation(value)
      }
      return result
    }

    return obj
  }

  /**
   * Validate delay seconds
   */
  validateDelay(delaySeconds: number): void {
    if (delaySeconds < 0) {
      throw new Error('delaySeconds must be non-negative')
    }
    if (delaySeconds > MAX_DELAY_SECONDS) {
      throw new Error(`delaySeconds must not exceed ${MAX_DELAY_SECONDS}`)
    }
  }

  /**
   * Validate message size
   */
  validateSize(body: unknown, contentType: QueueContentType): void {
    const size = this.getMessageSize(body, contentType)

    if (size >= this.maxMessageSize) {
      const sizeKB = Math.round(size / 1024)
      const maxKB = Math.round(this.maxMessageSize / 1024)
      throw new Error(
        `Message size ${size} bytes (${sizeKB} KB) exceeds maximum ${this.maxMessageSize} bytes (${maxKB} KB) for content type: ${contentType}`
      )
    }

    // Warn for large but valid messages
    if (!this.disableWarnings && size > this.warnThreshold) {
      const sizeKB = Math.round(size / 1024)
      this.logger.warn('Large message detected approaching limit', {
        sizeKB,
        maxSizeKB: Math.round(this.maxMessageSize / 1024),
        contentType,
      })
    }
  }

  /**
   * Validate batch size
   */
  validateBatchSize(count: number): void {
    if (count > this.maxBatchSize) {
      throw new Error(`Batch size (${count} messages) exceeds maximum (${this.maxBatchSize} messages)`)
    }
  }

  /**
   * Validate batch total size
   */
  validateBatchTotalSize(totalSize: number): void {
    if (totalSize > this.maxBatchTotalSize) {
      const totalKB = Math.round(totalSize / 1024)
      const maxKB = Math.round(this.maxBatchTotalSize / 1024)
      throw new Error(
        `Batch total size ${totalSize} bytes (${totalKB} KB) exceeds limit ${this.maxBatchTotalSize} bytes (${maxKB} KB)`
      )
    }

    // Warn for large batch totals (>=200KB threshold)
    const batchWarnThreshold = 200 * 1024 // 200KB
    if (!this.disableWarnings && totalSize >= batchWarnThreshold) {
      const totalKB = Math.round(totalSize / 1024)
      this.logger.warn('Large batch total size detected approaching limit', {
        totalSizeKB: totalKB,
        maxTotalSizeKB: Math.round(this.maxBatchTotalSize / 1024),
      })
    }
  }
}

// ============================================================================
// Batch Handler
// ============================================================================

/**
 * BatchHandler manages efficient batch operations
 * Features:
 * - Pre-validation of entire batch before processing
 * - Atomic batch operations
 * - Efficient memory management
 */
class BatchHandler<Body> {
  private messages: InternalMessage<Body>[]
  private maxRetries: number
  private validator: MessageValidator

  constructor(messages: InternalMessage<Body>[], maxRetries: number, validator: MessageValidator) {
    this.messages = messages
    this.maxRetries = maxRetries
    this.validator = validator
  }

  /**
   * Validate and prepare a batch of messages
   * Returns prepared messages ready for insertion
   */
  prepareBatch(
    requests: MessageSendRequest<Body>[],
    batchDelaySeconds: number = 0
  ): InternalMessage<Body>[] {
    // Validate batch size first
    this.validator.validateBatchSize(requests.length)

    // Validate all messages and calculate total size
    let totalSize = 0
    for (const msg of requests) {
      const contentType = msg.contentType || 'json'
      const delaySeconds = msg.delaySeconds ?? batchDelaySeconds

      this.validator.validateDelay(delaySeconds)
      this.validator.validateSize(msg.body, contentType)

      // Calculate total batch size
      totalSize += this.validator.getMessageSize(msg.body, contentType)
    }

    // Validate total batch size
    this.validator.validateBatchTotalSize(totalSize)

    // All validations passed, create messages
    const now = new Date()
    const prepared: InternalMessage<Body>[] = []

    for (const msg of requests) {
      const contentType = msg.contentType || 'json'
      const delaySeconds = msg.delaySeconds ?? batchDelaySeconds
      const deliverAt = new Date(now.getTime() + delaySeconds * 1000)

      prepared.push({
        id: randomUUID(),
        body: msg.body,
        contentType,
        timestamp: now,
        deliverAt,
        attempts: 0,
        acknowledged: false,
        maxRetries: this.maxRetries
      })
    }

    return prepared
  }

  /**
   * Add prepared messages to the queue
   */
  addToQueue(prepared: InternalMessage<Body>[]): void {
    this.messages.push(...prepared)
  }
}

// ============================================================================
// Dead Letter Queue
// ============================================================================

/**
 * DeadLetterQueue handles messages that exceed retry limits
 * Features:
 * - Stores failed messages with metadata
 * - Allows inspection and reprocessing
 */
class DeadLetterQueue<Body = unknown> {
  private entries: DeadLetterEntry<Body>[] = []
  private enabled: boolean

  constructor(enabled: boolean = false) {
    this.enabled = enabled
  }

  /**
   * Check if DLQ is enabled
   */
  isEnabled(): boolean {
    return this.enabled
  }

  /**
   * Add a message to the dead letter queue
   */
  add(message: InternalMessage<Body>, reason: string): void {
    if (!this.enabled) return

    this.entries.push({
      originalId: message.id,
      body: message.body,
      contentType: message.contentType,
      timestamp: message.timestamp,
      failedAt: new Date(),
      attempts: message.attempts,
      reason
    })
  }

  /**
   * Get all entries in the dead letter queue
   */
  getEntries(): readonly DeadLetterEntry<Body>[] {
    return this.entries
  }

  /**
   * Get the number of entries in the dead letter queue
   */
  size(): number {
    return this.entries.length
  }

  /**
   * Clear all entries from the dead letter queue
   */
  clear(): void {
    this.entries = []
  }

  /**
   * Remove and return entries for reprocessing
   */
  drain(limit?: number): DeadLetterEntry<Body>[] {
    const count = limit ?? this.entries.length
    return this.entries.splice(0, count)
  }
}

// ============================================================================
// Consumer Message Implementation
// ============================================================================

/**
 * Create a consumer message from an internal message
 */
function createConsumerMessage<Body>(
  internal: InternalMessage<Body>,
  dlq: DeadLetterQueue<Body>,
  onAck: () => void,
  onRetry: (delaySeconds: number) => void
): Message<Body> {
  return {
    id: internal.id,
    timestamp: internal.timestamp,
    body: internal.body,
    attempts: internal.attempts,

    ack: () => {
      internal.acknowledged = true
      onAck()
    },

    retry: (options?: MessageRetryOptions) => {
      const delay = options?.delaySeconds || 0

      // Check if max retries exceeded
      if (internal.attempts >= internal.maxRetries && dlq.isEnabled()) {
        internal.acknowledged = true
        dlq.add(internal, `Max retries (${internal.maxRetries}) exceeded`)
        return
      }

      internal.deliverAt = new Date(Date.now() + delay * 1000)
      onRetry(delay)
    }
  }
}

// ============================================================================
// Queue Implementation
// ============================================================================

/**
 * Queue implementation with improved batch handling and dead letter queue support
 * Features:
 * - Efficient batch operations with pre-validation
 * - Dead letter queue for failed messages
 * - Configurable retry limits
 *
 * @example
 * ```typescript
 * const queue = new Queue('events', { maxRetries: 5 });
 * await queue.send({ type: 'click', target: 'button' });
 *
 * const stats = queue.getStats();
 * console.log(`Pending: ${stats.pending}, Acknowledged: ${stats.acknowledged}`);
 * ```
 */
export class Queue<Body = unknown> {
  private messages: InternalMessage<Body>[] = []
  private queueName: string
  private batchHandler: BatchHandler<Body>
  private dlq: DeadLetterQueue<Body>
  private maxRetries: number
  private defaultRetryDelay: number
  private validator: MessageValidator

  constructor(name: string = 'default-queue', options?: QueueOptions) {
    this.queueName = name
    this.maxRetries = options?.maxRetries ?? 3
    this.defaultRetryDelay = options?.defaultRetryDelay ?? 0
    this.validator = new MessageValidator(options)
    this.dlq = new DeadLetterQueue<Body>(options?.enableDeadLetterQueue ?? false)
    this.batchHandler = new BatchHandler(this.messages, this.maxRetries, this.validator)
  }

  /**
   * Send a single message to the queue
   */
  async send(body: Body, options?: QueueSendOptions): Promise<void> {
    const contentType = options?.contentType || 'json'
    const delaySeconds = options?.delaySeconds ?? 0

    // Validate
    this.validator.validateDelay(delaySeconds)
    this.validator.validateSize(body, contentType)

    const now = new Date()
    const deliverAt = new Date(now.getTime() + delaySeconds * 1000)

    const message: InternalMessage<Body> = {
      id: randomUUID(),
      body,
      contentType,
      timestamp: now,
      deliverAt,
      attempts: 0,
      acknowledged: false,
      maxRetries: this.maxRetries
    }

    this.messages.push(message)
  }

  /**
   * Send multiple messages to the queue
   * Uses BatchHandler for efficient processing
   */
  async sendBatch(
    messages: Iterable<MessageSendRequest<Body>>,
    options?: QueueSendBatchOptions
  ): Promise<void> {
    const messageArray = Array.from(messages)
    const batchDelaySeconds = options?.delaySeconds ?? 0

    // Use batch handler for validation and preparation
    const prepared = this.batchHandler.prepareBatch(messageArray, batchDelaySeconds)
    this.batchHandler.addToQueue(prepared)
  }

  /**
   * Get pending messages (for testing/consumer simulation)
   */
  getPendingMessages(): readonly InternalMessage<Body>[] {
    const now = new Date()
    return this.messages.filter(m => !m.acknowledged && m.deliverAt <= now)
  }

  /**
   * Create a message batch for consumer processing
   * Features:
   * - Automatic attempt tracking
   * - Dead letter queue integration
   * - Batch acknowledgement support
   */
  createMessageBatch(): MessageBatch<Body> {
    const now = new Date()
    const pendingMessages = this.messages.filter(m => !m.acknowledged && m.deliverAt <= now)

    const consumerMessages: Message<Body>[] = pendingMessages.map(internal => {
      internal.attempts++

      return createConsumerMessage(
        internal,
        this.dlq,
        () => {}, // onAck - internal state already updated
        () => {}  // onRetry - internal state already updated
      )
    })

    return {
      queue: this.queueName,
      messages: consumerMessages,

      ackAll: () => {
        for (const internal of pendingMessages) {
          internal.acknowledged = true
        }
      },

      retryAll: (options?: MessageRetryOptions) => {
        const delay = options?.delaySeconds || this.defaultRetryDelay

        for (const internal of pendingMessages) {
          // Check if max retries exceeded
          if (internal.attempts >= internal.maxRetries && this.dlq.isEnabled()) {
            internal.acknowledged = true
            this.dlq.add(internal, `Max retries (${internal.maxRetries}) exceeded (batch retry)`)
          } else {
            internal.deliverAt = new Date(Date.now() + delay * 1000)
          }
        }
      }
    }
  }

  /**
   * Get total message count (for testing)
   */
  getMessageCount(): number {
    return this.messages.length
  }

  /**
   * Get acknowledged message count
   */
  getAcknowledgedCount(): number {
    return this.messages.filter(m => m.acknowledged).length
  }

  /**
   * Clear all messages (for testing)
   */
  clear(): void {
    this.messages = []
    // Update batch handler reference
    this.batchHandler = new BatchHandler(this.messages, this.maxRetries, this.validator)
  }

  /**
   * Purge acknowledged messages from the queue
   * Call periodically to free memory
   */
  purgeAcknowledged(): number {
    const initialCount = this.messages.length
    this.messages = this.messages.filter(m => !m.acknowledged)
    // Update batch handler reference
    this.batchHandler = new BatchHandler(this.messages, this.maxRetries, this.validator)
    return initialCount - this.messages.length
  }

  // ============================================================================
  // Dead Letter Queue Access
  // ============================================================================

  /**
   * Get the dead letter queue
   */
  getDeadLetterQueue(): {
    entries: readonly DeadLetterEntry<Body>[]
    size: number
    drain: (limit?: number) => DeadLetterEntry<Body>[]
    clear: () => void
  } {
    return {
      entries: this.dlq.getEntries(),
      size: this.dlq.size(),
      drain: (limit) => this.dlq.drain(limit),
      clear: () => this.dlq.clear()
    }
  }

  /**
   * Check if dead letter queue is enabled
   */
  isDeadLetterQueueEnabled(): boolean {
    return this.dlq.isEnabled()
  }

  // ============================================================================
  // Queue Statistics
  // ============================================================================

  /**
   * Get queue statistics
   */
  getStats(): {
    total: number
    pending: number
    acknowledged: number
    delayed: number
    deadLetterQueueSize: number
  } {
    const now = new Date()
    const pending = this.messages.filter(m => !m.acknowledged && m.deliverAt <= now).length
    const delayed = this.messages.filter(m => !m.acknowledged && m.deliverAt > now).length
    const acknowledged = this.messages.filter(m => m.acknowledged).length

    return {
      total: this.messages.length,
      pending,
      acknowledged,
      delayed,
      deadLetterQueueSize: this.dlq.size()
    }
  }
}

/**
 * Create a new Queue instance
 * @param name Queue name (default: 'default-queue')
 * @param options Queue configuration options
 *
 * @example
 * ```typescript
 * // Simple queue
 * const queue = createQueue('notifications');
 *
 * // Queue with dead letter queue
 * const dlqQueue = createQueue('orders', {
 *   maxRetries: 3,
 *   enableDeadLetterQueue: true,
 *   defaultRetryDelay: 5
 * });
 * ```
 */
export function createQueue<Body = unknown>(name?: string, options?: QueueOptions): Queue<Body> {
  return new Queue<Body>(name, options)
}

export default Queue
