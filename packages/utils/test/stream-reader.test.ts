import { describe, it, expect } from 'vitest'
import { StreamReader } from '../src/stream-reader.js'

describe('StreamReader', () => {
  describe('toArrayBuffer', () => {
    it('should convert string to ArrayBuffer', async () => {
      const buffer = await StreamReader.toArrayBuffer('Hello, World!')
      const text = new TextDecoder().decode(buffer)
      expect(text).toBe('Hello, World!')
    })

    it('should handle null input', async () => {
      const buffer = await StreamReader.toArrayBuffer(null)
      expect(buffer.byteLength).toBe(0)
    })

    it('should copy ArrayBuffer', async () => {
      const original = new TextEncoder().encode('test').buffer
      const buffer = await StreamReader.toArrayBuffer(original as ArrayBuffer)
      expect(buffer.byteLength).toBe(original.byteLength)
      // Ensure it's a copy
      expect(buffer).not.toBe(original)
    })

    it('should handle ArrayBufferView (Uint8Array)', async () => {
      const view = new Uint8Array([1, 2, 3, 4])
      const buffer = await StreamReader.toArrayBuffer(view)
      expect(new Uint8Array(buffer)).toEqual(view)
    })

    it('should handle ReadableStream', async () => {
      const data = 'Stream content'
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(data))
          controller.close()
        }
      })
      const buffer = await StreamReader.toArrayBuffer(stream)
      const text = new TextDecoder().decode(buffer)
      expect(text).toBe(data)
    })
  })

  describe('readStream', () => {
    it('should read multi-chunk stream', async () => {
      const chunks = ['Hello', ' ', 'World']
      let index = 0
      const stream = new ReadableStream({
        pull(controller) {
          if (index < chunks.length) {
            controller.enqueue(new TextEncoder().encode(chunks[index]))
            index++
          } else {
            controller.close()
          }
        }
      })

      const buffer = await StreamReader.readStream(stream)
      const text = new TextDecoder().decode(buffer)
      expect(text).toBe('Hello World')
    })

    it('should handle empty stream', async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.close()
        }
      })

      const buffer = await StreamReader.readStream(stream)
      expect(buffer.byteLength).toBe(0)
    })
  })

  describe('combineChunks', () => {
    it('should combine multiple chunks', () => {
      const chunks = [
        new Uint8Array([1, 2]),
        new Uint8Array([3, 4]),
        new Uint8Array([5])
      ]
      const buffer = StreamReader.combineChunks(chunks, 5)
      expect(new Uint8Array(buffer)).toEqual(new Uint8Array([1, 2, 3, 4, 5]))
    })

    it('should handle empty chunks array', () => {
      const buffer = StreamReader.combineChunks([], 0)
      expect(buffer.byteLength).toBe(0)
    })
  })

  describe('createStream', () => {
    it('should create readable stream from ArrayBuffer', async () => {
      const data = new TextEncoder().encode('Test data')
      const stream = StreamReader.createStream(data.buffer as ArrayBuffer)

      const reader = stream.getReader()
      const chunks: Uint8Array[] = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      const result = StreamReader.combineChunks(chunks, data.length)
      expect(new TextDecoder().decode(result)).toBe('Test data')
    })

    it('should respect chunk size', async () => {
      const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
      const stream = StreamReader.createStream(data.buffer as ArrayBuffer, 3)

      const reader = stream.getReader()
      const chunks: Uint8Array[] = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
      }

      // With chunk size 3 and 8 bytes total, we should get 3 chunks: [3, 3, 2]
      expect(chunks.length).toBe(3)
      expect(chunks[0].length).toBe(3)
      expect(chunks[1].length).toBe(3)
      expect(chunks[2].length).toBe(2)
    })
  })
})
