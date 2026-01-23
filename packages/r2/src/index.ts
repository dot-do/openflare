/**
 * @openflare/r2 - Portable R2 Bucket implementation
 *
 * Provides a fully Cloudflare R2-compatible object storage interface that can run on any platform.
 *
 * @example Basic object operations
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // Put an object
 * await bucket.put('documents/report.pdf', pdfData, {
 *   httpMetadata: {
 *     contentType: 'application/pdf'
 *   },
 *   customMetadata: {
 *     author: 'Alice',
 *     department: 'Engineering'
 *   }
 * });
 *
 * // Get an object
 * const object = await bucket.get('documents/report.pdf');
 * if (object) {
 *   console.log(object.key); // 'documents/report.pdf'
 *   console.log(object.size); // 12345
 *   const data = await object.arrayBuffer();
 * }
 *
 * // Delete an object
 * await bucket.delete('documents/report.pdf');
 * ```
 *
 * @example Working with streams
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // Upload large file as stream
 * const fileStream = createReadStream('large-video.mp4');
 * await bucket.put('videos/large-video.mp4', fileStream);
 *
 * // Download as stream for efficient memory usage
 * const object = await bucket.get('videos/large-video.mp4');
 * if (object) {
 *   const stream = object.body;
 *   // Pipe stream to response or file
 * }
 * ```
 *
 * @example Listing objects with pagination
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // List objects with prefix
 * const listed = await bucket.list({
 *   prefix: 'images/',
 *   limit: 100
 * });
 *
 * for (const object of listed.objects) {
 *   console.log(`${object.key} - ${object.size} bytes`);
 * }
 *
 * // Paginate through all results
 * let cursor = listed.truncated ? listed.cursor : undefined;
 * while (cursor) {
 *   const next = await bucket.list({ prefix: 'images/', cursor });
 *   // Process next.objects
 *   cursor = next.truncated ? next.cursor : undefined;
 * }
 * ```
 *
 * @example Conditional operations with ETags
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // Get object with its ETag
 * const object = await bucket.get('config.json');
 * const currentEtag = object?.etag;
 *
 * // Update only if ETag matches (optimistic locking)
 * const updated = await bucket.put('config.json', newData, {
 *   onlyIf: { etagMatches: currentEtag }
 * });
 *
 * if (!updated) {
 *   console.log('Config was modified by another process');
 * }
 * ```
 *
 * @example Multipart uploads for large files
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // Start multipart upload
 * const upload = await bucket.createMultipartUpload('large-file.bin', {
 *   httpMetadata: { contentType: 'application/octet-stream' }
 * });
 *
 * // Upload parts in parallel
 * const part1 = await upload.uploadPart(1, chunk1);
 * const part2 = await upload.uploadPart(2, chunk2);
 * const part3 = await upload.uploadPart(3, chunk3);
 *
 * // Complete the upload
 * await upload.complete([part1, part2, part3]);
 *
 * // Or abort if needed
 * // await upload.abort();
 * ```
 *
 * @example Range requests for partial downloads
 * ```typescript
 * import { createR2Bucket } from '@openflare/r2';
 *
 * const bucket = createR2Bucket();
 *
 * // Get first 1KB of file
 * const object = await bucket.get('large-file.bin', {
 *   range: { offset: 0, length: 1024 }
 * });
 *
 * // Get last 1KB of file
 * const tail = await bucket.get('large-file.bin', {
 *   range: { suffix: 1024 }
 * });
 * ```
 *
 * @packageDocumentation
 */

// Re-export types
export type {
  R2HTTPMetadata,
  R2Checksums,
  R2Conditional,
  R2Range,
  R2ListOptions,
  R2PutOptions,
  R2GetOptions,
  R2Objects,
  R2UploadedPart,
  R2ObjectLike,
  R2ObjectBodyLike,
  R2BucketInterface
} from './types.js'

// Re-export utilities
export { StreamReader, ConditionalChecker, generateEtag, md5Hash } from './utils.js'

// Re-export object classes
export { R2Object, R2ObjectBody } from './objects.js'

// Re-export multipart classes
export { MultipartUploadManager, R2MultipartUpload } from './multipart.js'

// Re-export main class
export { R2Bucket } from './bucket.js'

// Factory function
import { R2Bucket } from './bucket.js'

/**
 * Create a new R2 bucket instance
 *
 * @example
 * ```typescript
 * const bucket = createR2Bucket();
 *
 * // Use for object storage
 * await bucket.put('data.json', JSON.stringify({ key: 'value' }));
 * ```
 */
export function createR2Bucket(): R2Bucket {
  return new R2Bucket()
}

export default R2Bucket
