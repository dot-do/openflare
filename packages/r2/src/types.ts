// @openflare/r2 - Type definitions

/**
 * R2 HTTP metadata
 */
export interface R2HTTPMetadata {
  contentType?: string
  contentLanguage?: string
  contentDisposition?: string
  contentEncoding?: string
  cacheControl?: string
  cacheExpiry?: Date
}

/**
 * R2 checksums
 */
export interface R2Checksums {
  md5?: ArrayBuffer
  sha1?: ArrayBuffer
  sha256?: ArrayBuffer
  sha384?: ArrayBuffer
  sha512?: ArrayBuffer
}

/**
 * R2 conditional options
 */
export interface R2Conditional {
  etagMatches?: string
  etagDoesNotMatch?: string
  uploadedBefore?: Date
  uploadedAfter?: Date
  secondsGranularity?: boolean
}

/**
 * R2 range options
 */
export interface R2Range {
  offset?: number
  length?: number
  suffix?: number
}

/**
 * R2 list options
 */
export interface R2ListOptions {
  prefix?: string
  cursor?: string
  delimiter?: string
  limit?: number
  include?: ('httpMetadata' | 'customMetadata')[]
}

/**
 * R2 put options
 */
export interface R2PutOptions {
  httpMetadata?: R2HTTPMetadata
  customMetadata?: Record<string, string>
  md5?: ArrayBuffer | string
  sha1?: ArrayBuffer | string
  sha256?: ArrayBuffer | string
  sha384?: ArrayBuffer | string
  sha512?: ArrayBuffer | string
  storageClass?: string
  onlyIf?: R2Conditional
}

/**
 * R2 get options
 */
export interface R2GetOptions {
  onlyIf?: R2Conditional
  range?: R2Range
}

/**
 * R2 Objects result
 */
export interface R2Objects {
  objects: R2ObjectLike[]
  truncated: boolean
  cursor?: string
  delimitedPrefixes: string[]
}

/**
 * R2 uploaded part
 */
export interface R2UploadedPart {
  partNumber: number
  etag: string
}

/**
 * Internal storage entry
 */
export interface StorageEntry {
  data: ArrayBuffer
  uploaded: Date
  version: string
  etag: string
  httpMetadata?: R2HTTPMetadata
  customMetadata?: Record<string, string>
  storageClass: string
  checksums: R2Checksums
}

/**
 * Internal multipart upload state
 */
export interface MultipartUploadState {
  key: string
  uploadId: string
  parts: Map<number, { data: ArrayBuffer; etag: string }>
  httpMetadata?: R2HTTPMetadata
  customMetadata?: Record<string, string>
  aborted: boolean
  createdAt: Date
}

/**
 * R2Object-like interface for type consistency
 */
export interface R2ObjectLike {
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
  writeHttpMetadata(headers: Headers): void
}

/**
 * R2ObjectBody-like interface for type consistency
 */
export interface R2ObjectBodyLike extends R2ObjectLike {
  readonly body: ReadableStream
  bodyUsed: boolean
  arrayBuffer(): Promise<ArrayBuffer>
  text(): Promise<string>
  json<T = unknown>(): Promise<T>
  blob(): Promise<Blob>
}

/**
 * R2Bucket interface - Cloudflare Workers compatible
 */
export interface R2BucketInterface {
  get(key: string, options?: R2GetOptions): Promise<R2ObjectBodyLike | null>
  put(key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null, options?: R2PutOptions): Promise<R2ObjectLike | null>
  delete(keys: string | string[]): Promise<void>
  list(options?: R2ListOptions): Promise<R2Objects>
  head(key: string): Promise<R2ObjectLike | null>
}
