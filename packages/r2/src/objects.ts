// @openflare/r2 - R2Object classes

import { StreamReader } from './utils.js'
import type { StorageEntry, R2HTTPMetadata, R2Checksums, R2ObjectLike, R2ObjectBodyLike } from './types.js'

/**
 * R2Object class representing object metadata
 */
export class R2Object implements R2ObjectLike {
  readonly key: string
  readonly version: string
  readonly size: number
  readonly etag: string
  readonly httpEtag: string
  readonly uploaded: Date
  readonly httpMetadata?: R2HTTPMetadata
  readonly customMetadata?: Record<string, string>
  readonly checksums: R2Checksums
  readonly storageClass: string

  constructor(entry: StorageEntry, key: string) {
    this.key = key
    this.version = entry.version
    this.size = entry.data.byteLength
    this.etag = entry.etag
    this.httpEtag = `"${entry.etag}"`
    this.uploaded = entry.uploaded
    this.httpMetadata = entry.httpMetadata
    this.customMetadata = entry.customMetadata
    this.checksums = entry.checksums
    this.storageClass = entry.storageClass
  }

  writeHttpMetadata(headers: Headers): void {
    if (this.httpMetadata?.contentType) {
      headers.set('content-type', this.httpMetadata.contentType)
    }
    if (this.httpMetadata?.contentLanguage) {
      headers.set('content-language', this.httpMetadata.contentLanguage)
    }
    if (this.httpMetadata?.contentDisposition) {
      headers.set('content-disposition', this.httpMetadata.contentDisposition)
    }
    if (this.httpMetadata?.contentEncoding) {
      headers.set('content-encoding', this.httpMetadata.contentEncoding)
    }
    if (this.httpMetadata?.cacheControl) {
      headers.set('cache-control', this.httpMetadata.cacheControl)
    }
  }
}

/**
 * R2ObjectBody class representing object with body
 * Supports streaming reads for large objects
 */
export class R2ObjectBody extends R2Object implements R2ObjectBodyLike {
  readonly body: ReadableStream
  bodyUsed: boolean = false
  private _data: ArrayBuffer

  constructor(entry: StorageEntry, key: string, data?: ArrayBuffer) {
    super(entry, key)
    this._data = data || entry.data
    // Create streaming body that can handle large objects
    this.body = StreamReader.createStream(this._data)
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    if (this.bodyUsed) {
      throw new Error('Body already used')
    }
    this.bodyUsed = true
    return this._data.slice(0)
  }

  async text(): Promise<string> {
    const buffer = await this.arrayBuffer()
    return new TextDecoder().decode(buffer)
  }

  async json<T = unknown>(): Promise<T> {
    const text = await this.text()
    return JSON.parse(text)
  }

  async blob(): Promise<Blob> {
    const buffer = await this.arrayBuffer()
    return new Blob([buffer])
  }
}
