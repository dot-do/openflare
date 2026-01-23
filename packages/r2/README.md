# @openflare/r2

Portable R2 Bucket - run Cloudflare R2 anywhere. This package provides an R2Bucket-compatible implementation for object storage with support for multipart uploads and streaming.

## Installation

```bash
npm install @openflare/r2
```

## Basic Usage

```typescript
import { createR2Bucket } from '@openflare/r2';

// Create an R2 bucket
const bucket = createR2Bucket();

// Put an object
await bucket.put('hello.txt', 'Hello, World!');

// Get an object
const object = await bucket.get('hello.txt');
const text = await object.text();
console.log(text); // 'Hello, World!'

// Delete an object
await bucket.delete('hello.txt');
```

## API Overview

### R2Bucket Class

- `get(key, options?)` - Get an object
- `put(key, value, options?)` - Store an object
- `delete(keys)` - Delete object(s)
- `head(key)` - Get object metadata without body
- `list(options?)` - List objects
- `createMultipartUpload(key, options?)` - Start multipart upload
- `resumeMultipartUpload(key, uploadId)` - Resume multipart upload

### R2Object Class

- `key` - Object key
- `version` - Object version
- `size` - Size in bytes
- `etag` - Entity tag
- `uploaded` - Upload timestamp
- `httpMetadata` - HTTP metadata
- `customMetadata` - Custom metadata
- `checksums` - MD5/SHA checksums

### R2ObjectBody Class (extends R2Object)

- `body` - ReadableStream of the body
- `arrayBuffer()` - Get body as ArrayBuffer
- `text()` - Get body as string
- `json()` - Parse body as JSON
- `blob()` - Get body as Blob

## Put Options

```typescript
interface R2PutOptions {
  httpMetadata?: {
    contentType?: string;
    contentLanguage?: string;
    contentDisposition?: string;
    contentEncoding?: string;
    cacheControl?: string;
  };
  customMetadata?: Record<string, string>;
  md5?: ArrayBuffer | string;
  storageClass?: string;
  onlyIf?: R2Conditional;
}

// Put with metadata
await bucket.put('image.png', imageData, {
  httpMetadata: {
    contentType: 'image/png',
    cacheControl: 'max-age=31536000',
  },
  customMetadata: {
    uploadedBy: 'alice',
  },
});
```

## Get Options

```typescript
interface R2GetOptions {
  onlyIf?: R2Conditional;
  range?: {
    offset?: number;
    length?: number;
    suffix?: number;  // Get last N bytes
  };
}

// Get with range
const partial = await bucket.get('large-file.bin', {
  range: { offset: 0, length: 1024 },
});

// Conditional get
const obj = await bucket.get('file.txt', {
  onlyIf: { etagMatches: '"abc123"' },
});
```

## List Objects

```typescript
const result = await bucket.list({
  prefix: 'images/',
  delimiter: '/',
  limit: 100,
  include: ['httpMetadata', 'customMetadata'],
});

console.log(result.objects);           // Array of R2Object
console.log(result.delimitedPrefixes); // Common prefixes (folders)
console.log(result.truncated);         // More results available?
console.log(result.cursor);            // Cursor for next page
```

## Multipart Uploads

For large objects, use multipart uploads:

```typescript
// Create a multipart upload
const upload = await bucket.createMultipartUpload('large-file.bin', {
  httpMetadata: { contentType: 'application/octet-stream' },
});

// Upload parts
const parts = [];
let partNumber = 1;
for (const chunk of chunks) {
  const part = await upload.uploadPart(partNumber++, chunk);
  parts.push(part);
}

// Complete the upload
const object = await upload.complete(parts);

// Or abort if needed
await upload.abort();
```

## Resuming Multipart Uploads

```typescript
// Resume an existing upload
const upload = bucket.resumeMultipartUpload('large-file.bin', uploadId);

// Check uploaded parts
const uploadedParts = upload.getUploadedParts();
const uploadedSize = upload.getUploadedSize();

// Continue uploading remaining parts
const part = await upload.uploadPart(nextPartNumber, chunk);
```

## Conditional Operations

```typescript
interface R2Conditional {
  etagMatches?: string;
  etagDoesNotMatch?: string;
  uploadedBefore?: Date;
  uploadedAfter?: Date;
}

// Only update if not modified
await bucket.put('config.json', newConfig, {
  onlyIf: { etagMatches: currentEtag },
});
```

## Streaming Support

```typescript
// Put from a stream
const response = await fetch('https://example.com/large-file');
await bucket.put('file.bin', response.body);

// Stream reading
const object = await bucket.get('large-file.bin');
const reader = object.body.getReader();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  process(value);
}
```

## Documentation

For full documentation, visit [openflare.dev/docs/r2](https://openflare.dev/docs/r2).

## License

MIT
