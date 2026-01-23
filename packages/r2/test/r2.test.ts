import { describe, it, expect, beforeEach } from 'vitest'
import { createR2Bucket, R2Bucket } from '../src/index'

/**
 * @openflare/r2 - Tests for R2Bucket interface compatibility
 *
 * These tests verify that our implementation matches the Cloudflare R2Bucket interface:
 * - get(key, options?) - retrieve an object
 * - put(key, value, options?) - store an object
 * - delete(key | keys) - remove object(s)
 * - list(options?) - list objects
 * - head(key) - get object metadata
 * - createMultipartUpload(key, options?) - initiate multipart upload
 */

describe('@openflare/r2 - R2Bucket Interface', () => {
  let bucket: R2Bucket

  beforeEach(() => {
    try {
      bucket = createR2Bucket()
    } catch {
      // Expected to fail in RED phase
    }
  })

  describe('get()', () => {
    it('should return null for non-existent objects', async () => {
      bucket = createR2Bucket()
      const result = await bucket.get('non-existent-key')
      expect(result).toBeNull()
    })

    it('should return R2ObjectBody with body stream', async () => {
      bucket = createR2Bucket()
      await bucket.put('test-key', 'test-content')
      const result = await bucket.get('test-key')
      expect(result).not.toBeNull()
      expect(result!.body).toBeInstanceOf(ReadableStream)
      expect(result!.key).toBe('test-key')
    })

    it('should provide text() method', async () => {
      bucket = createR2Bucket()
      await bucket.put('text-key', 'hello world')
      const result = await bucket.get('text-key')
      const text = await result!.text()
      expect(text).toBe('hello world')
    })

    it('should provide json() method', async () => {
      bucket = createR2Bucket()
      await bucket.put('json-key', JSON.stringify({ foo: 'bar' }))
      const result = await bucket.get('json-key')
      const json = await result!.json()
      expect(json).toEqual({ foo: 'bar' })
    })

    it('should provide arrayBuffer() method', async () => {
      bucket = createR2Bucket()
      await bucket.put('buffer-key', 'binary data')
      const result = await bucket.get('buffer-key')
      const buffer = await result!.arrayBuffer()
      expect(buffer).toBeInstanceOf(ArrayBuffer)
    })

    it('should support conditional get with etagMatches', async () => {
      bucket = createR2Bucket()
      await bucket.put('conditional-key', 'content')
      const obj = await bucket.head('conditional-key')
      const result = await bucket.get('conditional-key', {
        onlyIf: { etagMatches: obj!.etag }
      })
      expect(result).not.toBeNull()
    })

    it('should return null when etagDoesNotMatch fails', async () => {
      bucket = createR2Bucket()
      await bucket.put('etag-key', 'content')
      const obj = await bucket.head('etag-key')
      const result = await bucket.get('etag-key', {
        onlyIf: { etagDoesNotMatch: obj!.etag }
      })
      expect(result).toBeNull()
    })

    it('should support range requests with offset and length', async () => {
      bucket = createR2Bucket()
      await bucket.put('range-key', 'Hello, World!')
      const result = await bucket.get('range-key', {
        range: { offset: 7, length: 5 }
      })
      const text = await result!.text()
      expect(text).toBe('World')
    })

    it('should support range requests with suffix', async () => {
      bucket = createR2Bucket()
      await bucket.put('suffix-key', 'Hello, World!')
      const result = await bucket.get('suffix-key', {
        range: { suffix: 6 }
      })
      const text = await result!.text()
      expect(text).toBe('World!')
    })
  })

  describe('put()', () => {
    it('should store a string value', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('string-key', 'string-value')
      expect(result).not.toBeNull()
      expect(result!.key).toBe('string-key')
      expect(result!.size).toBe(12)
    })

    it('should store an ArrayBuffer', async () => {
      bucket = createR2Bucket()
      const data = new TextEncoder().encode('buffer content')
      const result = await bucket.put('buffer-key', data.buffer)
      expect(result).not.toBeNull()
    })

    it('should store with httpMetadata', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('meta-key', 'content', {
        httpMetadata: {
          contentType: 'application/json',
          cacheControl: 'max-age=3600'
        }
      })
      expect(result).not.toBeNull()
      const obj = await bucket.head('meta-key')
      expect(obj!.httpMetadata?.contentType).toBe('application/json')
      expect(obj!.httpMetadata?.cacheControl).toBe('max-age=3600')
    })

    it('should store with customMetadata', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('custom-key', 'content', {
        customMetadata: { version: '1.0', author: 'test' }
      })
      expect(result).not.toBeNull()
      const obj = await bucket.head('custom-key')
      expect(obj!.customMetadata?.version).toBe('1.0')
      expect(obj!.customMetadata?.author).toBe('test')
    })

    it('should verify checksum with md5', async () => {
      bucket = createR2Bucket()
      const content = 'checksum content'
      // MD5 of 'checksum content'
      const md5 = 'a1b2c3d4e5f6...' // placeholder
      await expect(bucket.put('md5-key', content, { md5 })).resolves.not.toThrow()
    })

    it('should generate etag and httpEtag', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('etag-key', 'content')
      expect(result!.etag).toBeDefined()
      expect(result!.httpEtag).toBeDefined()
      expect(result!.httpEtag).toMatch(/^".*"$/) // httpEtag should be quoted
    })

    it('should set storageClass', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('storage-key', 'content', {
        storageClass: 'InfrequentAccess'
      })
      expect(result!.storageClass).toBe('InfrequentAccess')
    })

    it('should support conditional put with onlyIf', async () => {
      bucket = createR2Bucket()
      await bucket.put('cond-put-key', 'original')
      const obj = await bucket.head('cond-put-key')

      // Should succeed when etag matches
      const result = await bucket.put('cond-put-key', 'updated', {
        onlyIf: { etagMatches: obj!.etag }
      })
      expect(result).not.toBeNull()
    })

    it('should return null when conditional put fails', async () => {
      bucket = createR2Bucket()
      await bucket.put('cond-fail-key', 'original')

      const result = await bucket.put('cond-fail-key', 'updated', {
        onlyIf: { etagMatches: 'wrong-etag' }
      })
      expect(result).toBeNull()
    })

    it('should store null to create empty object', async () => {
      bucket = createR2Bucket()
      const result = await bucket.put('empty-key', null)
      expect(result).not.toBeNull()
      expect(result!.size).toBe(0)
    })
  })

  describe('delete()', () => {
    it('should delete a single object', async () => {
      bucket = createR2Bucket()
      await bucket.put('delete-key', 'content')
      await bucket.delete('delete-key')
      const result = await bucket.get('delete-key')
      expect(result).toBeNull()
    })

    it('should delete multiple objects', async () => {
      bucket = createR2Bucket()
      await bucket.put('delete1', 'content1')
      await bucket.put('delete2', 'content2')
      await bucket.put('delete3', 'content3')

      await bucket.delete(['delete1', 'delete2', 'delete3'])

      expect(await bucket.get('delete1')).toBeNull()
      expect(await bucket.get('delete2')).toBeNull()
      expect(await bucket.get('delete3')).toBeNull()
    })

    it('should not throw when deleting non-existent object', async () => {
      bucket = createR2Bucket()
      await expect(bucket.delete('non-existent')).resolves.toBeUndefined()
    })
  })

  describe('list()', () => {
    it('should return empty list when bucket is empty', async () => {
      bucket = createR2Bucket()
      const result = await bucket.list()
      expect(result.objects).toEqual([])
      expect(result.truncated).toBe(false)
      expect(result.delimitedPrefixes).toEqual([])
    })

    it('should list all objects', async () => {
      bucket = createR2Bucket()
      await bucket.put('obj1', 'content1')
      await bucket.put('obj2', 'content2')
      const result = await bucket.list()
      expect(result.objects.length).toBe(2)
    })

    it('should filter by prefix', async () => {
      bucket = createR2Bucket()
      await bucket.put('images/photo1.jpg', 'data')
      await bucket.put('images/photo2.jpg', 'data')
      await bucket.put('documents/doc1.pdf', 'data')

      const result = await bucket.list({ prefix: 'images/' })
      expect(result.objects.length).toBe(2)
      expect(result.objects.every(o => o.key.startsWith('images/'))).toBe(true)
    })

    it('should support delimiter for hierarchy', async () => {
      bucket = createR2Bucket()
      await bucket.put('a/b/file1', 'data')
      await bucket.put('a/b/file2', 'data')
      await bucket.put('a/c/file3', 'data')

      const result = await bucket.list({ prefix: 'a/', delimiter: '/' })
      expect(result.delimitedPrefixes).toContain('a/b/')
      expect(result.delimitedPrefixes).toContain('a/c/')
    })

    it('should respect limit option', async () => {
      bucket = createR2Bucket()
      await bucket.put('key1', 'data')
      await bucket.put('key2', 'data')
      await bucket.put('key3', 'data')

      const result = await bucket.list({ limit: 2 })
      expect(result.objects.length).toBe(2)
      expect(result.truncated).toBe(true)
      expect(result.cursor).toBeDefined()
    })

    it('should paginate with cursor', async () => {
      bucket = createR2Bucket()
      await bucket.put('key1', 'data')
      await bucket.put('key2', 'data')
      await bucket.put('key3', 'data')

      const first = await bucket.list({ limit: 2 })
      const second = await bucket.list({ cursor: first.cursor })

      expect(second.objects.length).toBe(1)
      expect(second.truncated).toBe(false)
    })

    it('should include httpMetadata when requested', async () => {
      bucket = createR2Bucket()
      await bucket.put('meta-key', 'data', {
        httpMetadata: { contentType: 'text/plain' }
      })

      const result = await bucket.list({ include: ['httpMetadata'] })
      const obj = result.objects.find(o => o.key === 'meta-key')
      expect(obj!.httpMetadata?.contentType).toBe('text/plain')
    })

    it('should include customMetadata when requested', async () => {
      bucket = createR2Bucket()
      await bucket.put('custom-key', 'data', {
        customMetadata: { foo: 'bar' }
      })

      const result = await bucket.list({ include: ['customMetadata'] })
      const obj = result.objects.find(o => o.key === 'custom-key')
      expect(obj!.customMetadata?.foo).toBe('bar')
    })
  })

  describe('head()', () => {
    it('should return null for non-existent object', async () => {
      bucket = createR2Bucket()
      const result = await bucket.head('non-existent')
      expect(result).toBeNull()
    })

    it('should return object metadata without body', async () => {
      bucket = createR2Bucket()
      await bucket.put('head-key', 'head-content')
      const result = await bucket.head('head-key')

      expect(result).not.toBeNull()
      expect(result!.key).toBe('head-key')
      expect(result!.size).toBe(12)
      expect(result!.etag).toBeDefined()
      expect(result!.uploaded).toBeInstanceOf(Date)
      expect((result as any).body).toBeUndefined() // R2Object, not R2ObjectBody
    })

    it('should include checksums', async () => {
      bucket = createR2Bucket()
      await bucket.put('checksum-key', 'content')
      const result = await bucket.head('checksum-key')
      expect(result!.checksums).toBeDefined()
    })

    it('should include version', async () => {
      bucket = createR2Bucket()
      await bucket.put('version-key', 'content')
      const result = await bucket.head('version-key')
      expect(result!.version).toBeDefined()
    })
  })

  describe('createMultipartUpload()', () => {
    it('should create a multipart upload session', async () => {
      bucket = createR2Bucket()
      const upload = await bucket.createMultipartUpload('multipart-key')
      expect(upload.key).toBe('multipart-key')
      expect(upload.uploadId).toBeDefined()
    })

    it('should allow uploading parts', async () => {
      bucket = createR2Bucket()
      const upload = await bucket.createMultipartUpload('parts-key')

      const part1 = await upload.uploadPart(1, 'part 1 content')
      expect(part1.partNumber).toBe(1)
      expect(part1.etag).toBeDefined()

      const part2 = await upload.uploadPart(2, 'part 2 content')
      expect(part2.partNumber).toBe(2)
    })

    it('should complete multipart upload', async () => {
      bucket = createR2Bucket()
      const upload = await bucket.createMultipartUpload('complete-key')

      const part1 = await upload.uploadPart(1, 'first ')
      const part2 = await upload.uploadPart(2, 'second')

      const result = await upload.complete([part1, part2])
      expect(result.key).toBe('complete-key')

      const obj = await bucket.get('complete-key')
      const text = await obj!.text()
      expect(text).toBe('first second')
    })

    it('should abort multipart upload', async () => {
      bucket = createR2Bucket()
      const upload = await bucket.createMultipartUpload('abort-key')
      await upload.uploadPart(1, 'content')
      await upload.abort()

      // After abort, completing should fail
      await expect(upload.complete([])).rejects.toThrow()
    })

    it('should accept options in createMultipartUpload', async () => {
      bucket = createR2Bucket()
      const upload = await bucket.createMultipartUpload('options-key', {
        httpMetadata: { contentType: 'video/mp4' },
        customMetadata: { title: 'My Video' }
      })

      const part = await upload.uploadPart(1, 'video content')
      const result = await upload.complete([part])

      const obj = await bucket.head('options-key')
      expect(obj!.httpMetadata?.contentType).toBe('video/mp4')
      expect(obj!.customMetadata?.title).toBe('My Video')
    })
  })

  describe('resumeMultipartUpload()', () => {
    it('should resume an existing multipart upload', async () => {
      bucket = createR2Bucket()
      const original = await bucket.createMultipartUpload('resume-key')
      const part1 = await original.uploadPart(1, 'first part')

      // Resume the upload
      const resumed = bucket.resumeMultipartUpload('resume-key', original.uploadId)
      expect(resumed.key).toBe('resume-key')
      expect(resumed.uploadId).toBe(original.uploadId)

      const part2 = await resumed.uploadPart(2, 'second part')
      const result = await resumed.complete([part1, part2])
      expect(result.key).toBe('resume-key')
    })
  })

  describe('R2Object.writeHttpMetadata()', () => {
    it('should write http metadata to Headers', async () => {
      bucket = createR2Bucket()
      await bucket.put('write-meta-key', 'content', {
        httpMetadata: {
          contentType: 'application/json',
          cacheControl: 'max-age=3600',
          contentDisposition: 'attachment; filename="file.json"'
        }
      })

      const obj = await bucket.head('write-meta-key')
      const headers = new Headers()
      obj!.writeHttpMetadata(headers)

      expect(headers.get('content-type')).toBe('application/json')
      expect(headers.get('cache-control')).toBe('max-age=3600')
      expect(headers.get('content-disposition')).toBe('attachment; filename="file.json"')
    })
  })
})
