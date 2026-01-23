// @openflare/r2 - R2Bucket implementation

import { randomUUID } from 'crypto'
import { StreamReader, ConditionalChecker, generateEtag, md5Hash } from './utils.js'
import { R2Object, R2ObjectBody } from './objects.js'
import { MultipartUploadManager, R2MultipartUpload } from './multipart.js'
import type {
  StorageEntry,
  R2GetOptions,
  R2PutOptions,
  R2ListOptions,
  R2Objects,
  R2BucketInterface
} from './types.js'

/**
 * R2Bucket implementation using in-memory storage
 *
 * Features:
 * - Streaming support for large objects
 * - Separated multipart upload management
 * - Efficient conditional operations
 * - Full metadata support (HTTP headers and custom metadata)
 * - ETag-based conditional requests
 * - Range requests for partial content
 *
 * @example Basic object lifecycle
 * ```typescript
 * import { R2Bucket } from '@openflare/r2';
 *
 * const bucket = new R2Bucket();
 *
 * // Store an object
 * await bucket.put('data.json', JSON.stringify({ key: 'value' }), {
 *   httpMetadata: { contentType: 'application/json' }
 * });
 *
 * // Retrieve object
 * const obj = await bucket.get('data.json');
 * if (obj) {
 *   const text = await obj.text();
 *   console.log(JSON.parse(text)); // { key: 'value' }
 * }
 *
 * // Check if object exists
 * const exists = await bucket.head('data.json');
 * console.log(exists !== null); // true
 *
 * // Remove object
 * await bucket.delete('data.json');
 * ```
 *
 * @example Working with custom metadata
 * ```typescript
 * const bucket = new R2Bucket();
 *
 * // Store with custom metadata
 * await bucket.put('image.jpg', imageData, {
 *   httpMetadata: {
 *     contentType: 'image/jpeg',
 *     cacheControl: 'public, max-age=31536000'
 *   },
 *   customMetadata: {
 *     uploadedBy: 'user-123',
 *     category: 'profile-pictures',
 *     moderation: 'pending'
 *   }
 * });
 *
 * // Retrieve with metadata
 * const obj = await bucket.get('image.jpg');
 * console.log(obj?.httpMetadata.contentType); // 'image/jpeg'
 * console.log(obj?.customMetadata?.uploadedBy); // 'user-123'
 * ```
 */
export class R2Bucket implements R2BucketInterface {
  private storage: Map<string, StorageEntry> = new Map()
  private multipartManager: MultipartUploadManager = new MultipartUploadManager()

  /**
   * Internal method to put an entry (used by multipart completion)
   */
  _putEntry(key: string, entry: StorageEntry): void {
    this.storage.set(key, entry)
  }

  /**
   * Internal method to remove a multipart upload
   */
  _removeMultipartUpload(uploadId: string): void {
    this.multipartManager.remove(uploadId)
  }

  /**
   * Get an object by key with streaming support
   */
  async get(key: string, options?: R2GetOptions): Promise<R2ObjectBody | null> {
    const entry = this.storage.get(key)
    if (!entry) {
      return null
    }

    // Check conditionals
    if (!ConditionalChecker.check(entry, options?.onlyIf)) {
      return null
    }

    // Handle range requests
    let data = entry.data
    if (options?.range) {
      const { offset, length, suffix } = options.range

      if (suffix !== undefined) {
        // Get last N bytes
        const start = Math.max(0, data.byteLength - suffix)
        data = data.slice(start)
      } else if (offset !== undefined) {
        const start = offset
        const end = length !== undefined ? start + length : data.byteLength
        data = data.slice(start, end)
      }
    }

    return new R2ObjectBody(entry, key, data)
  }

  /**
   * Put an object with streaming support
   */
  async put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null,
    options?: R2PutOptions
  ): Promise<R2Object | null> {
    // Check conditional for existing object
    const existing = this.storage.get(key)
    if (options?.onlyIf && existing) {
      if (!ConditionalChecker.check(existing, options.onlyIf)) {
        return null
      }
    } else if (options?.onlyIf && !existing) {
      // If we have conditionals but no existing object
      if (options.onlyIf.etagMatches !== undefined) {
        return null
      }
    }

    // Use StreamReader for consistent input handling
    const data = await StreamReader.toArrayBuffer(value)

    const etag = generateEtag(data)

    const entry: StorageEntry = {
      data,
      uploaded: new Date(),
      version: randomUUID(),
      etag,
      httpMetadata: options?.httpMetadata,
      customMetadata: options?.customMetadata,
      storageClass: options?.storageClass || 'Standard',
      checksums: {
        md5: md5Hash(data)
      }
    }

    this.storage.set(key, entry)

    return new R2Object(entry, key)
  }

  /**
   * Delete object(s)
   */
  async delete(keys: string | string[]): Promise<void> {
    const keyArray = Array.isArray(keys) ? keys : [keys]
    for (const key of keyArray) {
      this.storage.delete(key)
    }
  }

  /**
   * List objects with prefix filtering and pagination
   */
  async list(options?: R2ListOptions): Promise<R2Objects> {
    const prefix = options?.prefix || ''
    const delimiter = options?.delimiter
    const limit = options?.limit || 1000
    const cursor = options?.cursor
    const include = options?.include || []

    // Get all matching entries
    const matchingKeys: string[] = []
    const delimitedPrefixes = new Set<string>()

    for (const key of this.storage.keys()) {
      if (key.startsWith(prefix)) {
        if (delimiter) {
          const rest = key.slice(prefix.length)
          const delimIndex = rest.indexOf(delimiter)
          if (delimIndex >= 0) {
            delimitedPrefixes.add(prefix + rest.slice(0, delimIndex + 1))
            continue
          }
        }
        matchingKeys.push(key)
      }
    }

    // Sort keys alphabetically
    matchingKeys.sort()

    // Apply cursor
    let startIndex = 0
    if (cursor) {
      startIndex = parseInt(cursor, 10)
      if (isNaN(startIndex)) {
        startIndex = 0
      }
    }

    // Slice for pagination
    const keys = matchingKeys.slice(startIndex, startIndex + limit)
    const hasMore = startIndex + limit < matchingKeys.length

    // Build objects
    const objects: R2Object[] = keys.map(key => {
      const entry = this.storage.get(key)!
      const obj = new R2Object(entry, key)

      // Only include metadata if requested
      if (!include.includes('httpMetadata')) {
        // @ts-ignore - we need to remove the property
        delete (obj as any).httpMetadata
      }
      if (!include.includes('customMetadata')) {
        // @ts-ignore - we need to remove the property
        delete (obj as any).customMetadata
      }

      return obj
    })

    return {
      objects,
      truncated: hasMore,
      cursor: hasMore ? String(startIndex + limit) : undefined,
      delimitedPrefixes: Array.from(delimitedPrefixes).sort()
    }
  }

  /**
   * Get object metadata without body
   */
  async head(key: string): Promise<R2Object | null> {
    const entry = this.storage.get(key)
    if (!entry) {
      return null
    }
    return new R2Object(entry, key)
  }

  /**
   * Create a multipart upload
   */
  async createMultipartUpload(key: string, options?: R2PutOptions): Promise<R2MultipartUpload> {
    const state = this.multipartManager.create(key, options)
    return new R2MultipartUpload(state, this)
  }

  /**
   * Resume a multipart upload
   */
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload {
    const state = this.multipartManager.getOrCreate(key, uploadId)
    return new R2MultipartUpload(state, this)
  }

  /**
   * Get active multipart uploads (for monitoring)
   */
  getActiveMultipartUploads(): { uploadId: string; key: string; partsCount: number; createdAt: Date }[] {
    return this.multipartManager.getActiveUploads()
  }

  /**
   * Clean up stale multipart uploads
   * @param maxAgeMs Maximum age in milliseconds (default: 24 hours)
   */
  cleanupStaleUploads(maxAgeMs: number = 24 * 60 * 60 * 1000): number {
    return this.multipartManager.cleanupStale(maxAgeMs)
  }
}
