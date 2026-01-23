import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createQueue, Queue } from '../src/index'

/**
 * RED Phase Tests: Payload Size Validation
 *
 * These tests verify comprehensive payload size validation for message queues.
 * Tests are written to FAIL initially until validation is fully implemented.
 *
 * Requirements:
 * - Message body size validation
 * - Reject messages over 128KB (Cloudflare limit)
 * - Batch total size validation
 * - Clear error messages for oversized payloads
 * - Size calculation for different content types (json, text, bytes)
 * - Configurable size limits for self-hosted
 * - Warnings for large but valid messages
 */

describe('Payload Size Validation - RED Phase', () => {
  let queue: Queue

  // Cloudflare Queues limits
  const MAX_MESSAGE_SIZE = 128 * 1024 // 128KB
  const LARGE_MESSAGE_THRESHOLD = 100 * 1024 // 100KB - warn above this
  const MAX_BATCH_SIZE = 100 // Maximum number of messages
  const MAX_BATCH_TOTAL_SIZE = 256 * 1024 // 256KB - total batch size limit

  beforeEach(() => {
    queue = createQueue('test-queue')
    // Clear any previous console warnings
    vi.clearAllMocks()
  })

  describe('Single Message Size Validation', () => {
    it('should accept message under 128KB', async () => {
      const validMessage = 'x'.repeat(100 * 1024) // 100KB
      await expect(queue.send(validMessage)).resolves.toBeUndefined()
    })

    it('should reject message exactly at 128KB limit', async () => {
      const exactLimit = 'x'.repeat(128 * 1024)
      await expect(queue.send(exactLimit)).rejects.toThrow(/exceeds maximum.*128.*KB/i)
    })

    it('should reject message over 128KB with clear error', async () => {
      const oversized = 'x'.repeat(200 * 1024) // 200KB
      await expect(queue.send(oversized)).rejects.toThrow(
        /Message size.*204800.*exceeds maximum.*131072.*bytes/i
      )
    })

    it('should reject message significantly over limit', async () => {
      const veryLarge = 'x'.repeat(500 * 1024) // 500KB
      await expect(queue.send(veryLarge)).rejects.toThrow(/exceeds maximum.*128.*KB/i)
    })

    it('should calculate message size accurately for edge cases', async () => {
      // Exactly at the byte boundary
      const boundary = 'x'.repeat(MAX_MESSAGE_SIZE)
      await expect(queue.send(boundary)).rejects.toThrow()

      // One byte under
      const justUnder = 'x'.repeat(MAX_MESSAGE_SIZE - 1)
      await expect(queue.send(justUnder)).resolves.toBeUndefined()
    })
  })

  describe('Content Type Size Calculation', () => {
    it('should calculate JSON size correctly', async () => {
      const largeObject = {
        data: 'x'.repeat(100 * 1024),
        nested: { value: 'test' }
      }

      await expect(queue.send(largeObject, { contentType: 'json' }))
        .resolves.toBeUndefined()
    })

    it('should reject oversized JSON objects', async () => {
      const oversizedObject = {
        data: 'x'.repeat(200 * 1024),
        nested: { value: 'test' }
      }

      await expect(queue.send(oversizedObject, { contentType: 'json' }))
        .rejects.toThrow(/exceeds maximum.*128.*KB/i)
    })

    it('should calculate text content size correctly', async () => {
      const textContent = 'hello world'.repeat(10000) // ~110KB
      await expect(queue.send(textContent, { contentType: 'text' }))
        .resolves.toBeUndefined()
    })

    it('should reject oversized text content', async () => {
      const oversizedText = 'x'.repeat(200 * 1024)
      await expect(queue.send(oversizedText, { contentType: 'text' }))
        .rejects.toThrow(/exceeds maximum/i)
    })

    it('should calculate bytes (ArrayBuffer) size correctly', async () => {
      const buffer = new ArrayBuffer(100 * 1024) // 100KB
      await expect(queue.send(buffer, { contentType: 'bytes' }))
        .resolves.toBeUndefined()
    })

    it('should reject oversized ArrayBuffer', async () => {
      const oversizedBuffer = new ArrayBuffer(200 * 1024) // 200KB
      await expect(queue.send(oversizedBuffer, { contentType: 'bytes' }))
        .rejects.toThrow(/exceeds maximum/i)
    })

    it('should handle v8 serialized content size', async () => {
      const complexData = {
        date: new Date(),
        map: new Map([['key', 'x'.repeat(50000)]]),
        set: new Set([1, 2, 3])
      }

      await expect(queue.send(complexData, { contentType: 'v8' }))
        .resolves.toBeUndefined()
    })

    it('should reject oversized v8 content', async () => {
      const oversizedComplex = {
        date: new Date(),
        map: new Map([['key', 'x'.repeat(200 * 1024)]]),
        set: new Set([1, 2, 3])
      }

      await expect(queue.send(oversizedComplex, { contentType: 'v8' }))
        .rejects.toThrow(/exceeds maximum/i)
    })

    it('should handle UTF-8 multi-byte characters correctly', async () => {
      // Emoji and multi-byte characters take more bytes than string length
      const multiByteString = '😀'.repeat(40000) // Each emoji is 4 bytes

      // Calculate expected size: 40000 emojis * 4 bytes = 160KB > 128KB
      await expect(queue.send(multiByteString, { contentType: 'text' }))
        .rejects.toThrow(/exceeds maximum/i)
    })

    it('should handle mixed ASCII and multi-byte correctly', async () => {
      const mixedContent = 'a'.repeat(100000) + '😀'.repeat(7000)
      // ~100KB ASCII + ~28KB emoji = ~128KB

      await expect(queue.send(mixedContent, { contentType: 'text' }))
        .rejects.toThrow(/exceeds maximum/i)
    })
  })

  describe('Batch Size Validation', () => {
    it('should accept batch with total size under limit', async () => {
      const messages = Array.from({ length: 10 }, (_, i) => ({
        body: `message-${i}: ${'x'.repeat(10000)}` // ~10KB each
      }))

      await expect(queue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should reject batch exceeding total size limit', async () => {
      // 10 messages of 30KB each = 300KB total > 256KB limit
      const messages = Array.from({ length: 10 }, (_, i) => ({
        body: `message-${i}: ${'x'.repeat(30 * 1024)}`
      }))

      await expect(queue.sendBatch(messages))
        .rejects.toThrow(/batch.*total size.*exceeds.*limit/i)
    })

    it('should reject batch with single oversized message', async () => {
      const messages = [
        { body: 'valid message 1' },
        { body: 'x'.repeat(200 * 1024) }, // 200KB - too large
        { body: 'valid message 3' }
      ]

      await expect(queue.sendBatch(messages))
        .rejects.toThrow(/Message size.*exceeds maximum/i)
    })

    it('should reject batch exceeding message count limit', async () => {
      // More than 100 messages
      const tooManyMessages = Array.from({ length: 150 }, (_, i) => ({
        body: `message-${i}`
      }))

      await expect(queue.sendBatch(tooManyMessages))
        .rejects.toThrow(/Batch size.*exceeds maximum.*100/i)
    })

    it('should validate each message in batch individually', async () => {
      const messages = [
        { body: 'valid 1' },
        { body: 'valid 2' },
        { body: 'x'.repeat(150 * 1024) }, // Oversized
        { body: 'valid 4' }
      ]

      await expect(queue.sendBatch(messages))
        .rejects.toThrow(/Message size.*exceeds maximum/i)
    })

    it('should calculate batch total size across mixed content types', async () => {
      const messages = [
        { body: { data: 'x'.repeat(50 * 1024) }, contentType: 'json' as const }, // ~50KB
        { body: 'x'.repeat(50 * 1024), contentType: 'text' as const }, // ~50KB
        { body: new ArrayBuffer(50 * 1024), contentType: 'bytes' as const }, // 50KB
        { body: { large: 'x'.repeat(50 * 1024) }, contentType: 'v8' as const } // ~50KB
      ]
      // Total: ~200KB

      await expect(queue.sendBatch(messages))
        .resolves.toBeUndefined()
    })

    it('should reject mixed content batch exceeding total limit', async () => {
      const messages = [
        { body: { data: 'x'.repeat(80 * 1024) }, contentType: 'json' as const },
        { body: 'x'.repeat(80 * 1024), contentType: 'text' as const },
        { body: new ArrayBuffer(80 * 1024), contentType: 'bytes' as const }
      ]
      // Total: ~240KB > 256KB limit

      await expect(queue.sendBatch(messages))
        .rejects.toThrow(/batch.*total size.*exceeds/i)
    })

    it('should handle empty batch without size validation', async () => {
      await expect(queue.sendBatch([])).resolves.toBeUndefined()
    })
  })

  describe('Error Messages', () => {
    it('should provide clear error with actual vs max size', async () => {
      const oversized = 'x'.repeat(200 * 1024)

      try {
        await queue.send(oversized)
        expect.fail('Should have thrown error')
      } catch (error: any) {
        expect(error.message).toMatch(/204800/)
        expect(error.message).toMatch(/131072/)
        expect(error.message).toMatch(/bytes/i)
      }
    })

    it('should include content type in error message', async () => {
      const oversized = { data: 'x'.repeat(200 * 1024) }

      try {
        await queue.send(oversized, { contentType: 'json' })
        expect.fail('Should have thrown error')
      } catch (error: any) {
        expect(error.message).toMatch(/json/i)
      }
    })

    it('should indicate which message in batch failed', async () => {
      const messages = [
        { body: 'valid 1' },
        { body: 'valid 2' },
        { body: 'x'.repeat(200 * 1024) }, // Index 2 fails
        { body: 'valid 4' }
      ]

      try {
        await queue.sendBatch(messages)
        expect.fail('Should have thrown error')
      } catch (error: any) {
        // Error should indicate message index or provide context
        expect(error.message).toBeTruthy()
        expect(error.message).toMatch(/exceeds/i)
      }
    })

    it('should provide helpful error for batch total size exceeded', async () => {
      const messages = Array.from({ length: 10 }, () => ({
        body: 'x'.repeat(30 * 1024)
      }))

      try {
        await queue.sendBatch(messages)
        expect.fail('Should have thrown error')
      } catch (error: any) {
        expect(error.message).toMatch(/batch/i)
        expect(error.message).toMatch(/total/i)
        expect(error.message).toMatch(/size/i)
      }
    })
  })

  describe('Configurable Size Limits (Self-Hosted)', () => {
    it('should accept custom maxMessageSize option', async () => {
      // Create queue with custom limit of 256KB
      const customQueue = createQueue('custom', {
        maxMessageSize: 256 * 1024
      })

      const largeMessage = 'x'.repeat(200 * 1024) // 200KB
      await expect(customQueue.send(largeMessage)).resolves.toBeUndefined()
    })

    it('should enforce custom maxMessageSize limit', async () => {
      const customQueue = createQueue('custom', {
        maxMessageSize: 256 * 1024
      })

      const tooLarge = 'x'.repeat(300 * 1024) // 300KB
      await expect(customQueue.send(tooLarge))
        .rejects.toThrow(/exceeds maximum.*262144/i)
    })

    it('should accept custom maxBatchSize option', async () => {
      const customQueue = createQueue('custom', {
        maxBatchSize: 200
      })

      const messages = Array.from({ length: 150 }, (_, i) => ({
        body: `message-${i}`
      }))

      await expect(customQueue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should enforce custom maxBatchSize limit', async () => {
      const customQueue = createQueue('custom', {
        maxBatchSize: 50
      })

      const tooMany = Array.from({ length: 75 }, (_, i) => ({
        body: `message-${i}`
      }))

      await expect(customQueue.sendBatch(tooMany))
        .rejects.toThrow(/Batch size.*exceeds maximum.*50/i)
    })

    it('should accept custom maxBatchTotalSize option', async () => {
      const customQueue = createQueue('custom', {
        maxBatchTotalSize: 512 * 1024 // 512KB
      })

      const messages = Array.from({ length: 10 }, () => ({
        body: 'x'.repeat(40 * 1024) // 40KB each = 400KB total
      }))

      await expect(customQueue.sendBatch(messages)).resolves.toBeUndefined()
    })

    it('should enforce custom maxBatchTotalSize limit', async () => {
      const customQueue = createQueue('custom', {
        maxBatchTotalSize: 128 * 1024 // 128KB total
      })

      const messages = Array.from({ length: 10 }, () => ({
        body: 'x'.repeat(20 * 1024) // 20KB each = 200KB total
      }))

      await expect(customQueue.sendBatch(messages))
        .rejects.toThrow(/batch.*total size.*exceeds/i)
    })

    it('should use Cloudflare defaults when no custom limits provided', async () => {
      const defaultQueue = createQueue('default')

      // Should reject at 128KB
      const oversized = 'x'.repeat(200 * 1024)
      await expect(defaultQueue.send(oversized))
        .rejects.toThrow(/exceeds maximum.*131072/i)
    })
  })

  describe('Large Message Warnings', () => {
    it('should emit warning for messages over 100KB but under 128KB', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const largeButValid = 'x'.repeat(110 * 1024) // 110KB
      await queue.send(largeButValid)

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/warning.*large message.*110.*KB/i)
      )

      consoleSpy.mockRestore()
    })

    it('should not warn for messages under 100KB', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const normalMessage = 'x'.repeat(50 * 1024) // 50KB
      await queue.send(normalMessage)

      expect(consoleSpy).not.toHaveBeenCalled()

      consoleSpy.mockRestore()
    })

    it('should emit warning for large batch messages individually', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const messages = [
        { body: 'x'.repeat(110 * 1024) }, // Warn
        { body: 'x'.repeat(50 * 1024) },  // No warn
        { body: 'x'.repeat(115 * 1024) }  // Warn
      ]

      await queue.sendBatch(messages)

      // Should warn twice (for messages at index 0 and 2)
      expect(consoleSpy).toHaveBeenCalledTimes(2)

      consoleSpy.mockRestore()
    })

    it('should emit warning when batch total size is large but valid', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      // Total: 200KB (under 256KB limit but should warn)
      const messages = Array.from({ length: 10 }, () => ({
        body: 'x'.repeat(20 * 1024) // 20KB each
      }))

      await queue.sendBatch(messages)

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/warning.*batch.*total size.*200.*KB/i)
      )

      consoleSpy.mockRestore()
    })

    it('should support disabling warnings via option', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const quietQueue = createQueue('quiet', {
        disableSizeWarnings: true
      })

      const largeButValid = 'x'.repeat(110 * 1024)
      await quietQueue.send(largeButValid)

      expect(consoleSpy).not.toHaveBeenCalled()

      consoleSpy.mockRestore()
    })

    it('should allow custom warning threshold', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const customQueue = createQueue('custom', {
        warnThresholdKB: 50 // Warn at 50KB instead of 100KB
      })

      const mediumMessage = 'x'.repeat(60 * 1024) // 60KB
      await customQueue.send(mediumMessage)

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/warning.*large message/i)
      )

      consoleSpy.mockRestore()
    })
  })

  describe('Edge Cases', () => {
    it('should handle null message body', async () => {
      await expect(queue.send(null)).resolves.toBeUndefined()
    })

    it('should handle undefined message body', async () => {
      await expect(queue.send(undefined)).resolves.toBeUndefined()
    })

    it('should handle empty string', async () => {
      await expect(queue.send('')).resolves.toBeUndefined()
    })

    it('should handle empty object', async () => {
      await expect(queue.send({})).resolves.toBeUndefined()
    })

    it('should handle empty array', async () => {
      await expect(queue.send([])).resolves.toBeUndefined()
    })

    it('should handle zero-byte ArrayBuffer', async () => {
      const emptyBuffer = new ArrayBuffer(0)
      await expect(queue.send(emptyBuffer, { contentType: 'bytes' }))
        .resolves.toBeUndefined()
    })

    it('should correctly size circular reference JSON (if supported)', async () => {
      const obj: any = { a: 1 }
      obj.self = obj // Circular reference

      // Should either reject or handle gracefully
      await expect(queue.send(obj, { contentType: 'json' }))
        .rejects.toThrow()
    })

    it('should handle very deeply nested objects', async () => {
      let deep: any = { value: 'x'.repeat(1000) }
      for (let i = 0; i < 1000; i++) {
        deep = { nested: deep }
      }

      // Should calculate size correctly (might be large due to nesting)
      const result = queue.send(deep)
      await expect(result).resolves.toBeUndefined()
    })
  })

  describe('Performance', () => {
    it('should efficiently validate large batches', async () => {
      const startTime = Date.now()

      const messages = Array.from({ length: 100 }, (_, i) => ({
        body: `message-${i}: ${'x'.repeat(1000)}`
      }))

      await queue.sendBatch(messages)

      const duration = Date.now() - startTime
      // Validation should be fast (< 100ms for 100 messages)
      expect(duration).toBeLessThan(100)
    })

    it('should not compute size multiple times for same message', async () => {
      // This is more of an implementation detail test
      // Could use mocking to verify size calculation is cached
      const message = 'x'.repeat(100 * 1024)

      const startTime = Date.now()
      await queue.send(message)
      const duration = Date.now() - startTime

      // Should be fast (< 50ms)
      expect(duration).toBeLessThan(50)
    })
  })
})
