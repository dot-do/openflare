// @openflare/r2 - Utility functions and classes

import { createHash } from 'crypto'
import type { StorageEntry, R2Conditional } from './types.js'

// Re-export StreamReader from shared utilities package
export { StreamReader } from '@openflare/utils'

// ============================================================================
// Hash Utilities
// ============================================================================

/**
 * Generate MD5 hash as ArrayBuffer
 */
export function md5Hash(data: ArrayBuffer): ArrayBuffer {
  const hash = createHash('md5')
  hash.update(new Uint8Array(data))
  const digest = hash.digest()
  return digest.buffer.slice(digest.byteOffset, digest.byteOffset + digest.byteLength)
}

/**
 * Generate etag from data
 */
export function generateEtag(data: ArrayBuffer): string {
  const hash = createHash('md5')
  hash.update(new Uint8Array(data))
  return hash.digest('hex')
}

// ============================================================================
// Conditional Checker
// ============================================================================

/**
 * ConditionalChecker validates R2 conditional operations
 */
export class ConditionalChecker {
  /**
   * Check if conditional matches the entry
   */
  static check(entry: StorageEntry | undefined, conditional?: R2Conditional): boolean {
    if (!conditional) return true
    if (!entry) return true

    if (conditional.etagMatches !== undefined) {
      if (entry.etag !== conditional.etagMatches) {
        return false
      }
    }

    if (conditional.etagDoesNotMatch !== undefined) {
      if (entry.etag === conditional.etagDoesNotMatch) {
        return false
      }
    }

    if (conditional.uploadedBefore !== undefined) {
      if (entry.uploaded >= conditional.uploadedBefore) {
        return false
      }
    }

    if (conditional.uploadedAfter !== undefined) {
      if (entry.uploaded <= conditional.uploadedAfter) {
        return false
      }
    }

    return true
  }
}
