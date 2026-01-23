// @openflare/utils - Binary search utilities

/**
 * Binary search utilities for efficient sorted array operations
 * Used for cursor-based pagination in list operations
 *
 * @example Finding first key greater than target
 * ```typescript
 * import { binarySearchGreater } from '@openflare/utils';
 *
 * const keys = ['a', 'b', 'c', 'd', 'e'];
 * const index = binarySearchGreater(keys, 'b'); // Returns 2 (index of 'c')
 * ```
 *
 * @example Finding first key with prefix
 * ```typescript
 * import { binarySearchPrefix } from '@openflare/utils';
 *
 * const keys = ['apple', 'app', 'banana', 'berry'];
 * const index = binarySearchPrefix(keys.sort(), 'ba'); // Returns 2 (index of 'banana')
 * ```
 */

/**
 * Binary search to find the first index greater than the given key
 * @param keys - Sorted array of keys
 * @param target - Target key to search for
 * @param prefix - Optional prefix to validate results against
 * @returns Index of first key greater than target
 */
export function binarySearchGreater(keys: string[], target: string, prefix?: string): number {
  let low = 0
  let high = keys.length

  while (low < high) {
    const mid = (low + high) >>> 1
    const midKey = keys[mid]
    if (midKey !== undefined && midKey <= target) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  // If we have a prefix, make sure we start at or after the first matching key
  const lowKey = keys[low]
  if (prefix && low < keys.length && lowKey !== undefined && !lowKey.startsWith(prefix)) {
    return binarySearchPrefix(keys, prefix)
  }

  return low
}

/**
 * Binary search to find the first key that starts with the given prefix
 * @param keys - Sorted array of keys
 * @param prefix - Prefix to search for
 * @returns Index of first key with the prefix
 */
export function binarySearchPrefix(keys: string[], prefix: string): number {
  let low = 0
  let high = keys.length

  while (low < high) {
    const mid = (low + high) >>> 1
    const midKey = keys[mid]
    if (midKey !== undefined && midKey < prefix) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  return low
}
