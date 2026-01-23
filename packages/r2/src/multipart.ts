// @openflare/r2 - Multipart upload management

import { randomUUID } from 'crypto'
import { StreamReader, generateEtag, md5Hash } from './utils.js'
import { R2Object } from './objects.js'
import type { MultipartUploadState, R2PutOptions, R2UploadedPart, StorageEntry } from './types.js'

/**
 * MultipartUploadManager handles the lifecycle and storage of multipart uploads
 * Separated from R2Bucket to reduce complexity and improve maintainability
 */
export class MultipartUploadManager {
  private uploads: Map<string, MultipartUploadState> = new Map()

  /**
   * Create a new multipart upload
   */
  create(key: string, options?: R2PutOptions): MultipartUploadState {
    const uploadId = randomUUID()
    const state: MultipartUploadState = {
      key,
      uploadId,
      parts: new Map(),
      httpMetadata: options?.httpMetadata,
      customMetadata: options?.customMetadata,
      aborted: false,
      createdAt: new Date()
    }

    this.uploads.set(uploadId, state)
    return state
  }

  /**
   * Get an existing upload state or create a new one for resume
   */
  getOrCreate(key: string, uploadId: string): MultipartUploadState {
    const existing = this.uploads.get(uploadId)
    if (existing) {
      return existing
    }

    // Create a new state for the resumed upload
    const newState: MultipartUploadState = {
      key,
      uploadId,
      parts: new Map(),
      aborted: false,
      createdAt: new Date()
    }
    this.uploads.set(uploadId, newState)
    return newState
  }

  /**
   * Remove a multipart upload
   */
  remove(uploadId: string): void {
    this.uploads.delete(uploadId)
  }

  /**
   * Get all active uploads (for debugging/monitoring)
   */
  getActiveUploads(): { uploadId: string; key: string; partsCount: number; createdAt: Date }[] {
    return Array.from(this.uploads.values())
      .filter(u => !u.aborted)
      .map(u => ({
        uploadId: u.uploadId,
        key: u.key,
        partsCount: u.parts.size,
        createdAt: u.createdAt
      }))
  }

  /**
   * Clean up stale uploads older than the specified age
   */
  cleanupStale(maxAgeMs: number): number {
    const now = Date.now()
    let cleaned = 0

    for (const [uploadId, state] of this.uploads.entries()) {
      if (now - state.createdAt.getTime() > maxAgeMs) {
        this.uploads.delete(uploadId)
        cleaned++
      }
    }

    return cleaned
  }
}

/**
 * R2MultipartUpload interface for bucket reference
 */
export interface R2BucketRef {
  _putEntry(key: string, entry: StorageEntry): void
  _removeMultipartUpload(uploadId: string): void
}

/**
 * R2MultipartUpload implementation with improved streaming support
 */
export class R2MultipartUpload {
  readonly key: string
  readonly uploadId: string
  private state: MultipartUploadState
  private bucket: R2BucketRef

  constructor(state: MultipartUploadState, bucket: R2BucketRef) {
    this.key = state.key
    this.uploadId = state.uploadId
    this.state = state
    this.bucket = bucket
  }

  /**
   * Upload a part with streaming support
   * Accepts string, ArrayBuffer, or ReadableStream
   */
  async uploadPart(partNumber: number, value: ReadableStream | ArrayBuffer | string): Promise<R2UploadedPart> {
    if (this.state.aborted) {
      throw new Error('Upload has been aborted')
    }

    // Validate part number (R2 requires 1-10000)
    if (partNumber < 1 || partNumber > 10000) {
      throw new Error('Part number must be between 1 and 10000')
    }

    // Use StreamReader for consistent input handling
    const data = await StreamReader.toArrayBuffer(value)

    const etag = generateEtag(data)
    this.state.parts.set(partNumber, { data, etag })

    return {
      partNumber,
      etag
    }
  }

  /**
   * Abort the multipart upload and clean up resources
   */
  async abort(): Promise<void> {
    this.state.aborted = true
    this.state.parts.clear()
    this.bucket._removeMultipartUpload(this.uploadId)
  }

  /**
   * Complete the multipart upload by combining all parts
   * Parts are combined in order by part number
   */
  async complete(uploadedParts: R2UploadedPart[]): Promise<R2Object> {
    if (this.state.aborted) {
      throw new Error('Upload has been aborted')
    }

    if (uploadedParts.length === 0) {
      throw new Error('At least one part is required to complete upload')
    }

    // Sort parts and validate
    const sortedParts = [...uploadedParts].sort((a, b) => a.partNumber - b.partNumber)
    let totalSize = 0

    for (const part of sortedParts) {
      const stored = this.state.parts.get(part.partNumber)
      if (!stored) {
        throw new Error(`Part ${part.partNumber} not found`)
      }
      if (stored.etag !== part.etag) {
        throw new Error(`ETag mismatch for part ${part.partNumber}`)
      }
      totalSize += stored.data.byteLength
    }

    // Combine parts efficiently using StreamReader utility
    const chunks: Uint8Array[] = []
    for (const part of sortedParts) {
      const stored = this.state.parts.get(part.partNumber)!
      chunks.push(new Uint8Array(stored.data))
    }
    const combined = StreamReader.combineChunks(chunks, totalSize)

    // Create the final object
    const entry: StorageEntry = {
      data: combined,
      uploaded: new Date(),
      version: randomUUID(),
      etag: generateEtag(combined),
      httpMetadata: this.state.httpMetadata,
      customMetadata: this.state.customMetadata,
      storageClass: 'Standard',
      checksums: {
        md5: md5Hash(combined)
      }
    }

    this.bucket._putEntry(this.key, entry)
    this.bucket._removeMultipartUpload(this.uploadId)

    return new R2Object(entry, this.key)
  }

  /**
   * Get the current state of uploaded parts
   */
  getUploadedParts(): R2UploadedPart[] {
    return Array.from(this.state.parts.entries())
      .map(([partNumber, { etag }]) => ({ partNumber, etag }))
      .sort((a, b) => a.partNumber - b.partNumber)
  }

  /**
   * Get the total size of uploaded parts so far
   */
  getUploadedSize(): number {
    let total = 0
    for (const { data } of this.state.parts.values()) {
      total += data.byteLength
    }
    return total
  }
}
