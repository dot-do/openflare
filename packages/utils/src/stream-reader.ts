// @openflare/utils - Stream reading utilities

/**
 * StreamReader provides utilities for reading various input types into ArrayBuffer
 * This is a shared utility used by both KV and R2 packages for consistent input handling.
 *
 * @example Reading a stream
 * ```typescript
 * import { StreamReader } from '@openflare/utils';
 *
 * const stream = new ReadableStream({ ... });
 * const buffer = await StreamReader.readStream(stream);
 * ```
 *
 * @example Converting any supported input to ArrayBuffer
 * ```typescript
 * import { StreamReader } from '@openflare/utils';
 *
 * // From string
 * const buffer1 = await StreamReader.toArrayBuffer('Hello, World!');
 *
 * // From Blob
 * const blob = new Blob(['data']);
 * const buffer2 = await StreamReader.toArrayBuffer(blob);
 *
 * // From ReadableStream
 * const buffer3 = await StreamReader.toArrayBuffer(stream);
 * ```
 */
export class StreamReader {
  /**
   * Read a ReadableStream into an ArrayBuffer with streaming support
   * Processes chunks as they arrive without buffering everything in memory first
   */
  static async readStream(stream: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
    const reader = stream.getReader()
    const chunks: Uint8Array[] = []
    let totalLength = 0

    try {
      while (true) {
        const { done, value: chunk } = await reader.read()
        if (done) break
        chunks.push(chunk)
        totalLength += chunk.length
      }
    } finally {
      reader.releaseLock()
    }

    return this.combineChunks(chunks, totalLength)
  }

  /**
   * Combine multiple Uint8Array chunks into a single ArrayBuffer
   */
  static combineChunks(chunks: Uint8Array[], totalLength: number): ArrayBuffer {
    const buffer = new ArrayBuffer(totalLength)
    const view = new Uint8Array(buffer)
    let offset = 0

    for (const chunk of chunks) {
      view.set(chunk, offset)
      offset += chunk.length
    }

    return buffer
  }

  /**
   * Convert any supported input value to ArrayBuffer
   */
  static async toArrayBuffer(
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null
  ): Promise<ArrayBuffer> {
    if (value === null) {
      return new ArrayBuffer(0)
    }

    if (typeof value === 'string') {
      return new TextEncoder().encode(value).buffer as ArrayBuffer
    }

    if (value instanceof ArrayBuffer) {
      return value.slice(0)
    }

    if (ArrayBuffer.isView(value)) {
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer
    }

    if (value instanceof Blob) {
      return await value.arrayBuffer()
    }

    // ReadableStream
    return this.readStream(value)
  }

  /**
   * Create a ReadableStream from ArrayBuffer with optional chunking for large data
   */
  static createStream(data: ArrayBuffer, chunkSize?: number): ReadableStream<Uint8Array> {
    const CHUNK_SIZE = chunkSize ?? data.byteLength // Default: emit all at once
    let offset = 0

    return new ReadableStream({
      pull(controller) {
        if (offset >= data.byteLength) {
          controller.close()
          return
        }

        const end = Math.min(offset + CHUNK_SIZE, data.byteLength)
        const chunk = new Uint8Array(data.slice(offset, end))
        controller.enqueue(chunk)
        offset = end
      }
    })
  }
}
