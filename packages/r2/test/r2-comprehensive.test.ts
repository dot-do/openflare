import { describe, it, expect, beforeEach } from 'vitest'
import { createR2Bucket, R2Bucket } from '../src/index'

/**
 * @openflare/r2 - Comprehensive RED phase test coverage
 *
 * This test suite provides comprehensive coverage for all R2Bucket operations:
 * 1. Bucket creation and operations
 * 2. put(), get(), delete(), head() methods
 * 3. list() with pagination
 * 4. Multipart uploads
 * 5. Conditional operations (onlyIf)
 * 6. Range requests
 * 7. Custom metadata and HTTP metadata
 */

describe('@openflare/r2 - Comprehensive Coverage', () => {
  let bucket: R2Bucket

  beforeEach(() => {
    bucket = createR2Bucket()
  })

  describe('1. Bucket Creation and Basic Operations', () => {
    it('should create a bucket instance', () => {
      expect(bucket).toBeDefined()
      expect(bucket).toBeInstanceOf(R2Bucket)
    })

    it('should allow multiple bucket instances', () => {
      const bucket1 = createR2Bucket()
      const bucket2 = createR2Bucket()
      expect(bucket1).not.toBe(bucket2)
    })

    it('should have isolated storage between bucket instances', async () => {
      const bucket1 = createR2Bucket()
      const bucket2 = createR2Bucket()

      await bucket1.put('test-key', 'bucket1-data')
      await bucket2.put('test-key', 'bucket2-data')

      const obj1 = await bucket1.get('test-key')
      const obj2 = await bucket2.get('test-key')

      expect(await obj1!.text()).toBe('bucket1-data')
      expect(await obj2!.text()).toBe('bucket2-data')
    })
  })

  describe('2. get() Method Coverage', () => {
    it('should return null for non-existent keys', async () => {
      const result = await bucket.get('does-not-exist')
      expect(result).toBeNull()
    })

    it('should retrieve object with body stream', async () => {
      await bucket.put('stream-key', 'test content')
      const obj = await bucket.get('stream-key')

      expect(obj).not.toBeNull()
      expect(obj!.body).toBeInstanceOf(ReadableStream)
      expect(obj!.key).toBe('stream-key')
    })

    it('should provide text() method for string content', async () => {
      const content = 'Hello, World!'
      await bucket.put('text-key', content)
      const obj = await bucket.get('text-key')

      const text = await obj!.text()
      expect(text).toBe(content)
    })

    it('should provide json() method for JSON content', async () => {
      const data = { name: 'test', value: 42, nested: { foo: 'bar' } }
      await bucket.put('json-key', JSON.stringify(data))
      const obj = await bucket.get('json-key')

      const json = await obj!.json()
      expect(json).toEqual(data)
    })

    it('should provide arrayBuffer() method', async () => {
      const content = 'buffer test'
      await bucket.put('buffer-key', content)
      const obj = await bucket.get('buffer-key')

      const buffer = await obj!.arrayBuffer()
      expect(buffer).toBeInstanceOf(ArrayBuffer)
      expect(buffer.byteLength).toBe(content.length)
    })

    it('should provide blob() method', async () => {
      const content = 'blob test'
      await bucket.put('blob-key', content)
      const obj = await bucket.get('blob-key')

      const blob = await obj!.blob()
      expect(blob).toBeInstanceOf(Blob)
      expect(blob.size).toBe(content.length)
    })

    it('should throw error when body is used multiple times', async () => {
      await bucket.put('once-key', 'content')
      const obj = await bucket.get('once-key')

      await obj!.text()
      await expect(obj!.text()).rejects.toThrow('Body already used')
    })

    it('should include all metadata in returned object', async () => {
      await bucket.put('meta-key', 'content', {
        httpMetadata: { contentType: 'text/plain' },
        customMetadata: { author: 'test' }
      })

      const obj = await bucket.get('meta-key')
      expect(obj!.etag).toBeDefined()
      expect(obj!.httpEtag).toBeDefined()
      expect(obj!.version).toBeDefined()
      expect(obj!.uploaded).toBeInstanceOf(Date)
      expect(obj!.size).toBe(7)
      expect(obj!.httpMetadata?.contentType).toBe('text/plain')
      expect(obj!.customMetadata?.author).toBe('test')
    })
  })

  describe('3. put() Method Coverage', () => {
    it('should store string values', async () => {
      const result = await bucket.put('string-key', 'test string')
      expect(result).not.toBeNull()
      expect(result!.key).toBe('string-key')
      expect(result!.size).toBe(11)
    })

    it('should store ArrayBuffer', async () => {
      const buffer = new TextEncoder().encode('test buffer').buffer
      const result = await bucket.put('buffer-key', buffer)

      expect(result).not.toBeNull()
      expect(result!.size).toBe(11)
    })

    it('should store ArrayBufferView (Uint8Array)', async () => {
      const view = new Uint8Array([1, 2, 3, 4, 5])
      const result = await bucket.put('view-key', view)

      expect(result).not.toBeNull()
      expect(result!.size).toBe(5)
    })

    it('should store Blob', async () => {
      const blob = new Blob(['blob content'], { type: 'text/plain' })
      const result = await bucket.put('blob-key', blob)

      expect(result).not.toBeNull()
      expect(result!.size).toBe(12)
    })

    it('should store null to create empty object', async () => {
      const result = await bucket.put('empty-key', null)

      expect(result).not.toBeNull()
      expect(result!.size).toBe(0)

      const obj = await bucket.get('empty-key')
      const text = await obj!.text()
      expect(text).toBe('')
    })

    it('should generate unique etag for each object', async () => {
      const result1 = await bucket.put('etag1', 'content1')
      const result2 = await bucket.put('etag2', 'content2')

      expect(result1!.etag).toBeDefined()
      expect(result2!.etag).toBeDefined()
      expect(result1!.etag).not.toBe(result2!.etag)
    })

    it('should format httpEtag with quotes', async () => {
      const result = await bucket.put('http-etag', 'content')
      expect(result!.httpEtag).toMatch(/^".*"$/)
      expect(result!.httpEtag).toBe(`"${result!.etag}"`)
    })

    it('should update etag when content changes', async () => {
      const result1 = await bucket.put('update-key', 'original')
      const result2 = await bucket.put('update-key', 'modified')

      expect(result1!.etag).not.toBe(result2!.etag)
    })

    it('should set default storageClass to Standard', async () => {
      const result = await bucket.put('storage-key', 'content')
      expect(result!.storageClass).toBe('Standard')
    })

    it('should accept custom storageClass', async () => {
      const result = await bucket.put('infrequent-key', 'content', {
        storageClass: 'InfrequentAccess'
      })
      expect(result!.storageClass).toBe('InfrequentAccess')
    })

    it('should generate version UUID', async () => {
      const result = await bucket.put('version-key', 'content')
      expect(result!.version).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    })

    it('should set uploaded timestamp', async () => {
      const before = new Date()
      const result = await bucket.put('time-key', 'content')
      const after = new Date()

      expect(result!.uploaded.getTime()).toBeGreaterThanOrEqual(before.getTime())
      expect(result!.uploaded.getTime()).toBeLessThanOrEqual(after.getTime())
    })

    it('should calculate checksums', async () => {
      const result = await bucket.put('checksum-key', 'content')
      expect(result!.checksums).toBeDefined()
      expect(result!.checksums.md5).toBeDefined()
    })
  })

  describe('4. delete() Method Coverage', () => {
    it('should delete single object', async () => {
      await bucket.put('delete-single', 'content')
      expect(await bucket.get('delete-single')).not.toBeNull()

      await bucket.delete('delete-single')
      expect(await bucket.get('delete-single')).toBeNull()
    })

    it('should delete multiple objects', async () => {
      await bucket.put('delete-1', 'content')
      await bucket.put('delete-2', 'content')
      await bucket.put('delete-3', 'content')

      await bucket.delete(['delete-1', 'delete-2', 'delete-3'])

      expect(await bucket.get('delete-1')).toBeNull()
      expect(await bucket.get('delete-2')).toBeNull()
      expect(await bucket.get('delete-3')).toBeNull()
    })

    it('should not throw when deleting non-existent object', async () => {
      await expect(bucket.delete('does-not-exist')).resolves.toBeUndefined()
    })

    it('should not affect other objects when deleting', async () => {
      await bucket.put('keep-1', 'content')
      await bucket.put('delete-me', 'content')
      await bucket.put('keep-2', 'content')

      await bucket.delete('delete-me')

      expect(await bucket.get('keep-1')).not.toBeNull()
      expect(await bucket.get('delete-me')).toBeNull()
      expect(await bucket.get('keep-2')).not.toBeNull()
    })

    it('should handle empty array in batch delete', async () => {
      await expect(bucket.delete([])).resolves.toBeUndefined()
    })
  })

  describe('5. head() Method Coverage', () => {
    it('should return null for non-existent object', async () => {
      const result = await bucket.head('does-not-exist')
      expect(result).toBeNull()
    })

    it('should return metadata without body', async () => {
      await bucket.put('head-key', 'test content')
      const result = await bucket.head('head-key')

      expect(result).not.toBeNull()
      expect(result!.key).toBe('head-key')
      expect(result!.size).toBe(12)
      expect((result as any).body).toBeUndefined()
    })

    it('should include all metadata fields', async () => {
      await bucket.put('meta-head', 'content', {
        httpMetadata: {
          contentType: 'application/json',
          cacheControl: 'max-age=3600'
        },
        customMetadata: { version: '1.0' }
      })

      const result = await bucket.head('meta-head')
      expect(result!.etag).toBeDefined()
      expect(result!.httpEtag).toBeDefined()
      expect(result!.version).toBeDefined()
      expect(result!.uploaded).toBeInstanceOf(Date)
      expect(result!.checksums).toBeDefined()
      expect(result!.storageClass).toBe('Standard')
      expect(result!.httpMetadata?.contentType).toBe('application/json')
      expect(result!.customMetadata?.version).toBe('1.0')
    })

    it('should provide writeHttpMetadata method', async () => {
      await bucket.put('write-meta', 'content', {
        httpMetadata: {
          contentType: 'text/html',
          contentLanguage: 'en-US',
          contentDisposition: 'inline',
          contentEncoding: 'gzip',
          cacheControl: 'no-cache'
        }
      })

      const obj = await bucket.head('write-meta')
      const headers = new Headers()
      obj!.writeHttpMetadata(headers)

      expect(headers.get('content-type')).toBe('text/html')
      expect(headers.get('content-language')).toBe('en-US')
      expect(headers.get('content-disposition')).toBe('inline')
      expect(headers.get('content-encoding')).toBe('gzip')
      expect(headers.get('cache-control')).toBe('no-cache')
    })
  })

  describe('6. list() Method Coverage', () => {
    it('should return empty list when bucket is empty', async () => {
      const result = await bucket.list()
      expect(result.objects).toEqual([])
      expect(result.truncated).toBe(false)
      expect(result.cursor).toBeUndefined()
      expect(result.delimitedPrefixes).toEqual([])
    })

    it('should list all objects', async () => {
      await bucket.put('obj-1', 'content')
      await bucket.put('obj-2', 'content')
      await bucket.put('obj-3', 'content')

      const result = await bucket.list()
      expect(result.objects.length).toBe(3)
      expect(result.truncated).toBe(false)
    })

    it('should sort objects alphabetically by key', async () => {
      await bucket.put('zebra', 'content')
      await bucket.put('apple', 'content')
      await bucket.put('mango', 'content')

      const result = await bucket.list()
      expect(result.objects.map(o => o.key)).toEqual(['apple', 'mango', 'zebra'])
    })

    it('should filter by prefix', async () => {
      await bucket.put('images/photo1.jpg', 'data')
      await bucket.put('images/photo2.jpg', 'data')
      await bucket.put('documents/doc1.pdf', 'data')
      await bucket.put('videos/video1.mp4', 'data')

      const result = await bucket.list({ prefix: 'images/' })
      expect(result.objects.length).toBe(2)
      expect(result.objects.every(o => o.key.startsWith('images/'))).toBe(true)
    })

    it('should handle empty prefix', async () => {
      await bucket.put('test', 'data')
      const result = await bucket.list({ prefix: '' })
      expect(result.objects.length).toBe(1)
    })

    it('should support delimiter for hierarchy', async () => {
      await bucket.put('root/a/file1.txt', 'data')
      await bucket.put('root/a/file2.txt', 'data')
      await bucket.put('root/b/file3.txt', 'data')
      await bucket.put('root/c/file4.txt', 'data')

      const result = await bucket.list({ prefix: 'root/', delimiter: '/' })
      expect(result.delimitedPrefixes).toContain('root/a/')
      expect(result.delimitedPrefixes).toContain('root/b/')
      expect(result.delimitedPrefixes).toContain('root/c/')
      expect(result.delimitedPrefixes.length).toBe(3)
    })

    it('should respect limit option', async () => {
      for (let i = 0; i < 10; i++) {
        await bucket.put(`key-${i}`, 'data')
      }

      const result = await bucket.list({ limit: 5 })
      expect(result.objects.length).toBe(5)
      expect(result.truncated).toBe(true)
      expect(result.cursor).toBeDefined()
    })

    it('should paginate with cursor', async () => {
      for (let i = 0; i < 10; i++) {
        await bucket.put(`key-${String(i).padStart(2, '0')}`, 'data')
      }

      const page1 = await bucket.list({ limit: 3 })
      expect(page1.objects.length).toBe(3)
      expect(page1.truncated).toBe(true)

      const page2 = await bucket.list({ cursor: page1.cursor })
      expect(page2.objects.length).toBeGreaterThan(0)

      // Ensure no overlap
      const page1Keys = new Set(page1.objects.map(o => o.key))
      const page2Keys = page2.objects.map(o => o.key)
      expect(page2Keys.every(k => !page1Keys.has(k))).toBe(true)
    })

    it('should handle pagination through all objects', async () => {
      for (let i = 0; i < 25; i++) {
        await bucket.put(`item-${String(i).padStart(3, '0')}`, 'data')
      }

      const allKeys: string[] = []
      let cursor: string | undefined = undefined

      do {
        const result = await bucket.list({ limit: 10, cursor })
        allKeys.push(...result.objects.map(o => o.key))
        cursor = result.truncated ? result.cursor : undefined
      } while (cursor)

      expect(allKeys.length).toBe(25)
      expect(new Set(allKeys).size).toBe(25) // All unique
    })

    it('should include httpMetadata when requested', async () => {
      await bucket.put('with-http', 'data', {
        httpMetadata: { contentType: 'application/json' }
      })
      await bucket.put('without-http', 'data')

      const result = await bucket.list({ include: ['httpMetadata'] })
      const obj = result.objects.find(o => o.key === 'with-http')
      expect(obj!.httpMetadata?.contentType).toBe('application/json')
    })

    it('should include customMetadata when requested', async () => {
      await bucket.put('with-custom', 'data', {
        customMetadata: { version: '2.0', author: 'test' }
      })

      const result = await bucket.list({ include: ['customMetadata'] })
      const obj = result.objects.find(o => o.key === 'with-custom')
      expect(obj!.customMetadata?.version).toBe('2.0')
      expect(obj!.customMetadata?.author).toBe('test')
    })

    it('should exclude metadata when not requested', async () => {
      await bucket.put('meta-key', 'data', {
        httpMetadata: { contentType: 'text/plain' },
        customMetadata: { foo: 'bar' }
      })

      const result = await bucket.list({ include: [] })
      const obj = result.objects.find(o => o.key === 'meta-key')
      expect(obj!.httpMetadata).toBeUndefined()
      expect(obj!.customMetadata).toBeUndefined()
    })

    it('should handle default limit of 1000', async () => {
      for (let i = 0; i < 1500; i++) {
        await bucket.put(`item-${i}`, 'data')
      }

      const result = await bucket.list()
      expect(result.objects.length).toBe(1000)
      expect(result.truncated).toBe(true)
    })
  })

  describe('7. Multipart Upload Coverage', () => {
    it('should create multipart upload', async () => {
      const upload = await bucket.createMultipartUpload('multipart-key')
      expect(upload.key).toBe('multipart-key')
      expect(upload.uploadId).toBeDefined()
      expect(upload.uploadId).toMatch(/^[0-9a-f-]+$/)
    })

    it('should upload parts sequentially', async () => {
      const upload = await bucket.createMultipartUpload('sequential-key')

      const part1 = await upload.uploadPart(1, 'part one ')
      expect(part1.partNumber).toBe(1)
      expect(part1.etag).toBeDefined()

      const part2 = await upload.uploadPart(2, 'part two ')
      expect(part2.partNumber).toBe(2)
      expect(part2.etag).toBeDefined()

      const part3 = await upload.uploadPart(3, 'part three')
      expect(part3.partNumber).toBe(3)
      expect(part3.etag).toBeDefined()
    })

    it('should complete multipart upload', async () => {
      const upload = await bucket.createMultipartUpload('complete-key')

      const part1 = await upload.uploadPart(1, 'first ')
      const part2 = await upload.uploadPart(2, 'second ')
      const part3 = await upload.uploadPart(3, 'third')

      const result = await upload.complete([part1, part2, part3])
      expect(result.key).toBe('complete-key')

      const obj = await bucket.get('complete-key')
      const text = await obj!.text()
      expect(text).toBe('first second third')
    })

    it('should complete upload with parts in any order', async () => {
      const upload = await bucket.createMultipartUpload('order-key')

      const part3 = await upload.uploadPart(3, 'third')
      const part1 = await upload.uploadPart(1, 'first ')
      const part2 = await upload.uploadPart(2, 'second ')

      const result = await upload.complete([part1, part2, part3])
      const obj = await bucket.get('order-key')
      const text = await obj!.text()
      expect(text).toBe('first second third')
    })

    it('should abort multipart upload', async () => {
      const upload = await bucket.createMultipartUpload('abort-key')
      await upload.uploadPart(1, 'part 1')
      await upload.uploadPart(2, 'part 2')

      await upload.abort()

      // After abort, completing should fail
      await expect(upload.complete([])).rejects.toThrow('Upload has been aborted')

      // Object should not exist
      expect(await bucket.get('abort-key')).toBeNull()
    })

    it('should reject uploadPart after abort', async () => {
      const upload = await bucket.createMultipartUpload('reject-key')
      await upload.abort()

      await expect(upload.uploadPart(1, 'data')).rejects.toThrow('Upload has been aborted')
    })

    it('should accept httpMetadata in multipart upload', async () => {
      const upload = await bucket.createMultipartUpload('meta-upload', {
        httpMetadata: {
          contentType: 'video/mp4',
          cacheControl: 'public, max-age=86400'
        }
      })

      const part = await upload.uploadPart(1, 'video data')
      await upload.complete([part])

      const obj = await bucket.head('meta-upload')
      expect(obj!.httpMetadata?.contentType).toBe('video/mp4')
      expect(obj!.httpMetadata?.cacheControl).toBe('public, max-age=86400')
    })

    it('should accept customMetadata in multipart upload', async () => {
      const upload = await bucket.createMultipartUpload('custom-upload', {
        customMetadata: {
          title: 'My Video',
          duration: '120',
          format: 'mp4'
        }
      })

      const part = await upload.uploadPart(1, 'video data')
      await upload.complete([part])

      const obj = await bucket.head('custom-upload')
      expect(obj!.customMetadata?.title).toBe('My Video')
      expect(obj!.customMetadata?.duration).toBe('120')
      expect(obj!.customMetadata?.format).toBe('mp4')
    })

    it('should validate part numbers (1-10000)', async () => {
      const upload = await bucket.createMultipartUpload('validate-key')

      await expect(upload.uploadPart(0, 'data')).rejects.toThrow('Part number must be between 1 and 10000')
      await expect(upload.uploadPart(10001, 'data')).rejects.toThrow('Part number must be between 1 and 10000')
    })

    it('should require at least one part to complete', async () => {
      const upload = await bucket.createMultipartUpload('empty-key')
      await expect(upload.complete([])).rejects.toThrow('At least one part is required')
    })

    it('should validate part existence on complete', async () => {
      const upload = await bucket.createMultipartUpload('missing-key')
      await upload.uploadPart(1, 'data')

      const fakePart = { partNumber: 99, etag: 'fake-etag' }
      await expect(upload.complete([fakePart])).rejects.toThrow('Part 99 not found')
    })

    it('should validate etag on complete', async () => {
      const upload = await bucket.createMultipartUpload('etag-validation')
      await upload.uploadPart(1, 'data')

      const wrongEtag = { partNumber: 1, etag: 'wrong-etag' }
      await expect(upload.complete([wrongEtag])).rejects.toThrow('ETag mismatch')
    })

    it('should handle large parts', async () => {
      const upload = await bucket.createMultipartUpload('large-key')

      // Create a 1MB part
      const largePart = new Uint8Array(1024 * 1024)
      for (let i = 0; i < largePart.length; i++) {
        largePart[i] = i % 256
      }

      const part = await upload.uploadPart(1, largePart.buffer)
      const result = await upload.complete([part])

      expect(result.size).toBe(1024 * 1024)
    })

    it('should support resuming multipart upload', async () => {
      const original = await bucket.createMultipartUpload('resume-key')
      const part1 = await original.uploadPart(1, 'first part ')

      // Resume using the uploadId
      const resumed = bucket.resumeMultipartUpload('resume-key', original.uploadId)
      expect(resumed.key).toBe('resume-key')
      expect(resumed.uploadId).toBe(original.uploadId)

      const part2 = await resumed.uploadPart(2, 'second part')
      const result = await resumed.complete([part1, part2])

      const obj = await bucket.get('resume-key')
      const text = await obj!.text()
      expect(text).toBe('first part second part')
    })

    it('should create new state when resuming non-existent upload', async () => {
      const fakeUploadId = 'fake-upload-id-12345'
      const resumed = bucket.resumeMultipartUpload('new-resume-key', fakeUploadId)

      expect(resumed.key).toBe('new-resume-key')
      expect(resumed.uploadId).toBe(fakeUploadId)

      // Should be able to use it like a new upload
      const part = await resumed.uploadPart(1, 'new part')
      const result = await resumed.complete([part])
      expect(result.key).toBe('new-resume-key')
    })
  })

  describe('8. Conditional Operations Coverage', () => {
    describe('etagMatches', () => {
      it('should return object when etag matches', async () => {
        await bucket.put('etag-test', 'content')
        const obj = await bucket.head('etag-test')

        const result = await bucket.get('etag-test', {
          onlyIf: { etagMatches: obj!.etag }
        })
        expect(result).not.toBeNull()
      })

      it('should return null when etag does not match', async () => {
        await bucket.put('etag-test', 'content')

        const result = await bucket.get('etag-test', {
          onlyIf: { etagMatches: 'wrong-etag' }
        })
        expect(result).toBeNull()
      })

      it('should allow conditional put when etag matches', async () => {
        await bucket.put('cond-put', 'original')
        const obj = await bucket.head('cond-put')

        const result = await bucket.put('cond-put', 'updated', {
          onlyIf: { etagMatches: obj!.etag }
        })
        expect(result).not.toBeNull()

        const updated = await bucket.get('cond-put')
        const text = await updated!.text()
        expect(text).toBe('updated')
      })

      it('should reject conditional put when etag does not match', async () => {
        await bucket.put('cond-put', 'original')

        const result = await bucket.put('cond-put', 'updated', {
          onlyIf: { etagMatches: 'wrong-etag' }
        })
        expect(result).toBeNull()

        // Original should remain
        const obj = await bucket.get('cond-put')
        const text = await obj!.text()
        expect(text).toBe('original')
      })
    })

    describe('etagDoesNotMatch', () => {
      it('should return object when etag does not match', async () => {
        await bucket.put('etag-not-match', 'content')

        const result = await bucket.get('etag-not-match', {
          onlyIf: { etagDoesNotMatch: 'different-etag' }
        })
        expect(result).not.toBeNull()
      })

      it('should return null when etag matches', async () => {
        await bucket.put('etag-not-match', 'content')
        const obj = await bucket.head('etag-not-match')

        const result = await bucket.get('etag-not-match', {
          onlyIf: { etagDoesNotMatch: obj!.etag }
        })
        expect(result).toBeNull()
      })
    })

    describe('uploadedBefore', () => {
      it('should return object when uploaded before date', async () => {
        await bucket.put('before-test', 'content')
        await new Promise(resolve => setTimeout(resolve, 10))

        const result = await bucket.get('before-test', {
          onlyIf: { uploadedBefore: new Date() }
        })
        expect(result).not.toBeNull()
      })

      it('should return null when uploaded after date', async () => {
        const pastDate = new Date(Date.now() - 1000)
        await bucket.put('before-test', 'content')

        const result = await bucket.get('before-test', {
          onlyIf: { uploadedBefore: pastDate }
        })
        expect(result).toBeNull()
      })
    })

    describe('uploadedAfter', () => {
      it('should return object when uploaded after date', async () => {
        const pastDate = new Date(Date.now() - 1000)
        await bucket.put('after-test', 'content')

        const result = await bucket.get('after-test', {
          onlyIf: { uploadedAfter: pastDate }
        })
        expect(result).not.toBeNull()
      })

      it('should return null when uploaded before date', async () => {
        await bucket.put('after-test', 'content')
        await new Promise(resolve => setTimeout(resolve, 10))

        const result = await bucket.get('after-test', {
          onlyIf: { uploadedAfter: new Date() }
        })
        expect(result).toBeNull()
      })
    })

    describe('Combined conditionals', () => {
      it('should support multiple conditions (all must pass)', async () => {
        await bucket.put('multi-cond', 'content')
        const obj = await bucket.head('multi-cond')
        const pastDate = new Date(Date.now() - 1000)

        const result = await bucket.get('multi-cond', {
          onlyIf: {
            etagMatches: obj!.etag,
            uploadedAfter: pastDate
          }
        })
        expect(result).not.toBeNull()
      })

      it('should fail if any condition fails', async () => {
        await bucket.put('multi-cond', 'content')
        const pastDate = new Date(Date.now() - 1000)

        const result = await bucket.get('multi-cond', {
          onlyIf: {
            etagMatches: 'wrong-etag',
            uploadedAfter: pastDate
          }
        })
        expect(result).toBeNull()
      })
    })
  })

  describe('9. Range Request Coverage', () => {
    const content = 'Hello, World! This is a test of range requests.'

    beforeEach(async () => {
      await bucket.put('range-test', content)
    })

    it('should support offset and length', async () => {
      const result = await bucket.get('range-test', {
        range: { offset: 0, length: 5 }
      })
      const text = await result!.text()
      expect(text).toBe('Hello')
    })

    it('should support offset without length (to end)', async () => {
      const result = await bucket.get('range-test', {
        range: { offset: 7 }
      })
      const text = await result!.text()
      expect(text).toBe('World! This is a test of range requests.')
    })

    it('should support suffix (last N bytes)', async () => {
      const result = await bucket.get('range-test', {
        range: { suffix: 9 }
      })
      const text = await result!.text()
      expect(text).toBe('requests.')
    })

    it('should handle offset at end of content', async () => {
      const result = await bucket.get('range-test', {
        range: { offset: content.length }
      })
      const text = await result!.text()
      expect(text).toBe('')
    })

    it('should handle suffix larger than content', async () => {
      const result = await bucket.get('range-test', {
        range: { suffix: 1000 }
      })
      const text = await result!.text()
      expect(text).toBe(content)
    })

    it('should handle zero-length range', async () => {
      const result = await bucket.get('range-test', {
        range: { offset: 5, length: 0 }
      })
      const text = await result!.text()
      expect(text).toBe('')
    })

    it('should handle range with binary data', async () => {
      const binaryData = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
      await bucket.put('binary-range', binaryData)

      const result = await bucket.get('binary-range', {
        range: { offset: 2, length: 5 }
      })
      const buffer = await result!.arrayBuffer()
      const view = new Uint8Array(buffer)

      expect(view.length).toBe(5)
      expect(Array.from(view)).toEqual([2, 3, 4, 5, 6])
    })
  })

  describe('10. HTTP Metadata Coverage', () => {
    it('should store and retrieve contentType', async () => {
      await bucket.put('content-type', 'data', {
        httpMetadata: { contentType: 'application/json' }
      })

      const obj = await bucket.head('content-type')
      expect(obj!.httpMetadata?.contentType).toBe('application/json')
    })

    it('should store and retrieve contentLanguage', async () => {
      await bucket.put('content-lang', 'data', {
        httpMetadata: { contentLanguage: 'en-US' }
      })

      const obj = await bucket.head('content-lang')
      expect(obj!.httpMetadata?.contentLanguage).toBe('en-US')
    })

    it('should store and retrieve contentDisposition', async () => {
      await bucket.put('content-disp', 'data', {
        httpMetadata: { contentDisposition: 'attachment; filename="file.pdf"' }
      })

      const obj = await bucket.head('content-disp')
      expect(obj!.httpMetadata?.contentDisposition).toBe('attachment; filename="file.pdf"')
    })

    it('should store and retrieve contentEncoding', async () => {
      await bucket.put('content-enc', 'data', {
        httpMetadata: { contentEncoding: 'gzip' }
      })

      const obj = await bucket.head('content-enc')
      expect(obj!.httpMetadata?.contentEncoding).toBe('gzip')
    })

    it('should store and retrieve cacheControl', async () => {
      await bucket.put('cache-ctrl', 'data', {
        httpMetadata: { cacheControl: 'public, max-age=31536000' }
      })

      const obj = await bucket.head('cache-ctrl')
      expect(obj!.httpMetadata?.cacheControl).toBe('public, max-age=31536000')
    })

    it('should support all HTTP metadata fields together', async () => {
      await bucket.put('all-meta', 'data', {
        httpMetadata: {
          contentType: 'text/html',
          contentLanguage: 'fr-FR',
          contentDisposition: 'inline',
          contentEncoding: 'br',
          cacheControl: 'no-store'
        }
      })

      const obj = await bucket.head('all-meta')
      expect(obj!.httpMetadata?.contentType).toBe('text/html')
      expect(obj!.httpMetadata?.contentLanguage).toBe('fr-FR')
      expect(obj!.httpMetadata?.contentDisposition).toBe('inline')
      expect(obj!.httpMetadata?.contentEncoding).toBe('br')
      expect(obj!.httpMetadata?.cacheControl).toBe('no-store')
    })

    it('should write HTTP metadata to Headers object', async () => {
      await bucket.put('write-headers', 'data', {
        httpMetadata: {
          contentType: 'application/pdf',
          cacheControl: 'max-age=3600'
        }
      })

      const obj = await bucket.get('write-headers')
      const headers = new Headers()
      obj!.writeHttpMetadata(headers)

      expect(headers.get('content-type')).toBe('application/pdf')
      expect(headers.get('cache-control')).toBe('max-age=3600')
    })
  })

  describe('11. Custom Metadata Coverage', () => {
    it('should store and retrieve single custom metadata field', async () => {
      await bucket.put('custom-single', 'data', {
        customMetadata: { key: 'value' }
      })

      const obj = await bucket.head('custom-single')
      expect(obj!.customMetadata?.key).toBe('value')
    })

    it('should store and retrieve multiple custom metadata fields', async () => {
      await bucket.put('custom-multi', 'data', {
        customMetadata: {
          author: 'Alice',
          version: '1.0.0',
          status: 'published',
          tags: 'important,urgent'
        }
      })

      const obj = await bucket.head('custom-multi')
      expect(obj!.customMetadata?.author).toBe('Alice')
      expect(obj!.customMetadata?.version).toBe('1.0.0')
      expect(obj!.customMetadata?.status).toBe('published')
      expect(obj!.customMetadata?.tags).toBe('important,urgent')
    })

    it('should support empty string values', async () => {
      await bucket.put('custom-empty', 'data', {
        customMetadata: { empty: '' }
      })

      const obj = await bucket.head('custom-empty')
      expect(obj!.customMetadata?.empty).toBe('')
    })

    it('should support special characters in keys', async () => {
      await bucket.put('custom-special', 'data', {
        customMetadata: { 'x-custom-header': 'value' }
      })

      const obj = await bucket.head('custom-special')
      expect(obj!.customMetadata?.['x-custom-header']).toBe('value')
    })

    it('should support special characters in values', async () => {
      await bucket.put('custom-special-val', 'data', {
        customMetadata: { message: 'Hello, World! @#$%^&*()' }
      })

      const obj = await bucket.head('custom-special-val')
      expect(obj!.customMetadata?.message).toBe('Hello, World! @#$%^&*()')
    })

    it('should preserve custom metadata through get()', async () => {
      await bucket.put('custom-preserve', 'data', {
        customMetadata: { preserved: 'true' }
      })

      const obj = await bucket.get('custom-preserve')
      expect(obj!.customMetadata?.preserved).toBe('true')
    })
  })

  describe('12. Edge Cases and Error Handling', () => {
    it('should handle empty string key', async () => {
      const result = await bucket.put('', 'content')
      expect(result!.key).toBe('')

      const obj = await bucket.get('')
      expect(obj).not.toBeNull()
    })

    it('should handle very long keys', async () => {
      const longKey = 'a'.repeat(1000)
      await bucket.put(longKey, 'content')

      const obj = await bucket.get(longKey)
      expect(obj!.key).toBe(longKey)
    })

    it('should handle keys with special characters', async () => {
      const specialKey = 'path/to/file-name_v1.2.3 (copy).txt'
      await bucket.put(specialKey, 'content')

      const obj = await bucket.get(specialKey)
      expect(obj!.key).toBe(specialKey)
    })

    it('should handle very large content', async () => {
      const largeContent = new Uint8Array(10 * 1024 * 1024) // 10MB
      const result = await bucket.put('large-file', largeContent)

      expect(result!.size).toBe(10 * 1024 * 1024)
    })

    it('should handle concurrent operations', async () => {
      const operations = []
      for (let i = 0; i < 100; i++) {
        operations.push(bucket.put(`concurrent-${i}`, `data-${i}`))
      }

      await Promise.all(operations)

      const result = await bucket.list()
      expect(result.objects.length).toBe(100)
    })

    it('should handle put then immediate get', async () => {
      await bucket.put('immediate', 'content')
      const obj = await bucket.get('immediate')
      expect(obj).not.toBeNull()
    })

    it('should handle put then immediate delete then get', async () => {
      await bucket.put('immediate-delete', 'content')
      await bucket.delete('immediate-delete')
      const obj = await bucket.get('immediate-delete')
      expect(obj).toBeNull()
    })

    it('should handle overwriting existing object', async () => {
      await bucket.put('overwrite', 'original')
      const obj1 = await bucket.head('overwrite')

      await bucket.put('overwrite', 'updated')
      const obj2 = await bucket.head('overwrite')

      expect(obj1!.etag).not.toBe(obj2!.etag)
      const content = await bucket.get('overwrite')
      const text = await content!.text()
      expect(text).toBe('updated')
    })

    it('should handle listing with no matching prefix', async () => {
      await bucket.put('images/photo.jpg', 'data')
      const result = await bucket.list({ prefix: 'videos/' })
      expect(result.objects.length).toBe(0)
    })

    it('should handle invalid cursor gracefully', async () => {
      const result = await bucket.list({ cursor: 'invalid-cursor' })
      expect(result.objects).toBeDefined()
    })
  })

  describe('13. Additional Bucket Management', () => {
    it('should track active multipart uploads', async () => {
      const upload1 = await bucket.createMultipartUpload('upload1')
      const upload2 = await bucket.createMultipartUpload('upload2')

      const active = bucket.getActiveMultipartUploads()
      expect(active.length).toBe(2)
      expect(active.some(u => u.key === 'upload1')).toBe(true)
      expect(active.some(u => u.key === 'upload2')).toBe(true)
    })

    it('should remove upload from active list after completion', async () => {
      const upload = await bucket.createMultipartUpload('complete-remove')
      const part = await upload.uploadPart(1, 'data')
      await upload.complete([part])

      const active = bucket.getActiveMultipartUploads()
      expect(active.some(u => u.key === 'complete-remove')).toBe(false)
    })

    it('should remove upload from active list after abort', async () => {
      const upload = await bucket.createMultipartUpload('abort-remove')
      await upload.abort()

      const active = bucket.getActiveMultipartUploads()
      expect(active.some(u => u.key === 'abort-remove')).toBe(false)
    })

    it('should clean up stale uploads', async () => {
      // Create an upload
      await bucket.createMultipartUpload('stale-upload')

      // Wait a small amount to ensure time has passed
      await new Promise(resolve => setTimeout(resolve, 10))

      // Clean up uploads older than 1ms
      const cleaned = bucket.cleanupStaleUploads(1)
      expect(cleaned).toBeGreaterThanOrEqual(1)

      // Verify it was removed
      const active = bucket.getActiveMultipartUploads()
      expect(active.some(u => u.key === 'stale-upload')).toBe(false)
    })

    it('should not clean up recent uploads', async () => {
      await bucket.createMultipartUpload('recent-upload')

      // Try to clean uploads older than 1 hour (should not clean recent ones)
      const cleaned = bucket.cleanupStaleUploads(60 * 60 * 1000)
      expect(cleaned).toBe(0)

      // Verify it still exists
      const active = bucket.getActiveMultipartUploads()
      expect(active.some(u => u.key === 'recent-upload')).toBe(true)
    })

    it('should exclude aborted uploads from active list', async () => {
      const upload1 = await bucket.createMultipartUpload('active-upload')
      const upload2 = await bucket.createMultipartUpload('aborted-upload')

      await upload2.abort()

      const active = bucket.getActiveMultipartUploads()
      expect(active.some(u => u.key === 'active-upload')).toBe(true)
      expect(active.some(u => u.key === 'aborted-upload')).toBe(false)
    })

    it('should track parts count in active uploads', async () => {
      const upload = await bucket.createMultipartUpload('parts-count')
      await upload.uploadPart(1, 'part1')
      await upload.uploadPart(2, 'part2')

      const active = bucket.getActiveMultipartUploads()
      const thisUpload = active.find(u => u.key === 'parts-count')
      expect(thisUpload?.partsCount).toBe(2)
    })

    it('should track creation time in active uploads', async () => {
      const before = new Date()
      const upload = await bucket.createMultipartUpload('timestamp')
      const after = new Date()

      const active = bucket.getActiveMultipartUploads()
      const thisUpload = active.find(u => u.key === 'timestamp')

      expect(thisUpload?.createdAt).toBeInstanceOf(Date)
      expect(thisUpload!.createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
      expect(thisUpload!.createdAt.getTime()).toBeLessThanOrEqual(after.getTime())
    })
  })

  describe('14. Multipart Upload Advanced Features', () => {
    it('should provide getUploadedParts() method', async () => {
      const upload = await bucket.createMultipartUpload('get-parts')
      await upload.uploadPart(1, 'part1')
      await upload.uploadPart(3, 'part3')
      await upload.uploadPart(2, 'part2')

      const parts = upload.getUploadedParts()
      expect(parts.length).toBe(3)
      // Should be sorted by part number
      expect(parts[0].partNumber).toBe(1)
      expect(parts[1].partNumber).toBe(2)
      expect(parts[2].partNumber).toBe(3)
      expect(parts[0].etag).toBeDefined()
    })

    it('should provide getUploadedSize() method', async () => {
      const upload = await bucket.createMultipartUpload('get-size')
      await upload.uploadPart(1, 'part1')
      await upload.uploadPart(2, 'part2part2')

      const size = upload.getUploadedSize()
      expect(size).toBe(5 + 10) // 'part1' + 'part2part2'
    })

    it('should return 0 size for upload with no parts', async () => {
      const upload = await bucket.createMultipartUpload('no-parts')
      expect(upload.getUploadedSize()).toBe(0)
    })

    it('should return empty array for upload with no parts', async () => {
      const upload = await bucket.createMultipartUpload('no-parts-list')
      expect(upload.getUploadedParts()).toEqual([])
    })

    it('should support ReadableStream as part value', async () => {
      const upload = await bucket.createMultipartUpload('stream-part')

      // Create a ReadableStream
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('streamed '))
          controller.enqueue(new TextEncoder().encode('content'))
          controller.close()
        }
      })

      const part = await upload.uploadPart(1, stream)
      expect(part.etag).toBeDefined()

      const result = await upload.complete([part])
      const obj = await bucket.get('stream-part')
      const text = await obj!.text()
      expect(text).toBe('streamed content')
    })

    it('should support ArrayBuffer as part value', async () => {
      const upload = await bucket.createMultipartUpload('buffer-part')
      const buffer = new TextEncoder().encode('buffer content').buffer

      const part = await upload.uploadPart(1, buffer)
      const result = await upload.complete([part])

      const obj = await bucket.get('buffer-part')
      const text = await obj!.text()
      expect(text).toBe('buffer content')
    })
  })

  describe('15. Stream and Chunking Edge Cases', () => {
    it('should handle put with ReadableStream input', async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('stream '))
          controller.enqueue(new TextEncoder().encode('data'))
          controller.close()
        }
      })

      const result = await bucket.put('stream-put', stream)
      expect(result!.size).toBe(11) // 'stream data'

      const obj = await bucket.get('stream-put')
      const text = await obj!.text()
      expect(text).toBe('stream data')
    })

    it('should handle chunked stream reading', async () => {
      const chunks = ['chunk1', 'chunk2', 'chunk3']
      const stream = new ReadableStream({
        start(controller) {
          for (const chunk of chunks) {
            controller.enqueue(new TextEncoder().encode(chunk))
          }
          controller.close()
        }
      })

      await bucket.put('chunked', stream)
      const obj = await bucket.get('chunked')
      const text = await obj!.text()
      expect(text).toBe('chunk1chunk2chunk3')
    })

    it('should handle empty ReadableStream', async () => {
      const stream = new ReadableStream({
        start(controller) {
          controller.close()
        }
      })

      const result = await bucket.put('empty-stream', stream)
      expect(result!.size).toBe(0)
    })

    it('should create chunked output stream', async () => {
      // Test with large enough data to potentially chunk
      const data = 'x'.repeat(1000)
      await bucket.put('large-data', data)

      const obj = await bucket.get('large-data')
      const reader = obj!.body.getReader()

      let receivedData = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        receivedData += new TextDecoder().decode(value)
      }

      expect(receivedData).toBe(data)
    })
  })

  describe('16. Conditional Edge Cases', () => {
    it('should handle conditional with undefined entry', async () => {
      // Testing internal ConditionalChecker behavior via put
      // When object doesn't exist and we have etagMatches, it should fail
      const result = await bucket.put('new-obj', 'data', {
        onlyIf: { etagMatches: 'some-etag' }
      })
      expect(result).toBeNull()
    })

    it('should handle conditional without any conditions', async () => {
      await bucket.put('no-cond', 'data')

      // Empty conditional object should allow operation
      const result = await bucket.get('no-cond', {
        onlyIf: {}
      })
      expect(result).not.toBeNull()
    })
  })

  describe('17. Metadata Edge Cases', () => {
    it('should handle objects without httpMetadata', async () => {
      await bucket.put('no-http-meta', 'data')

      const obj = await bucket.head('no-http-meta')
      const headers = new Headers()
      obj!.writeHttpMetadata(headers)

      // Should not add any headers
      expect(headers.get('content-type')).toBeNull()
    })

    it('should handle objects without customMetadata', async () => {
      await bucket.put('no-custom-meta', 'data')

      const obj = await bucket.head('no-custom-meta')
      expect(obj!.customMetadata).toBeUndefined()
    })

    it('should handle partial httpMetadata in writeHttpMetadata', async () => {
      await bucket.put('partial-meta', 'data', {
        httpMetadata: { contentType: 'text/plain' }
      })

      const obj = await bucket.head('partial-meta')
      const headers = new Headers()
      obj!.writeHttpMetadata(headers)

      expect(headers.get('content-type')).toBe('text/plain')
      expect(headers.get('cache-control')).toBeNull()
    })
  })
})
