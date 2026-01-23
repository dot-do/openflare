/**
 * Shared List Utilities for KV, R2, and DO Storage
 *
 * This module provides common list filtering, pagination, and cursor management
 * utilities to eliminate code duplication across storage implementations.
 *
 * Features:
 * - Prefix-based filtering with O(log n) binary search
 * - Cursor-based pagination with consistent format
 * - Support for both key-based and legacy numeric cursors
 * - Cross-storage compatibility (KV, R2, DO)
 */
/**
 * Filter items by prefix using simple array filter
 * For sorted arrays, consider using binarySearchPrefix for better performance
 *
 * @param items Array of items to filter
 * @param prefix Prefix to match (empty string returns all items)
 * @returns Filtered array of items matching the prefix
 */
export function listWithPrefix(items, prefix = '') {
    if (!prefix) {
        return items;
    }
    return items.filter(item => item.startsWith(prefix));
}
/**
 * Paginate items with cursor support
 * Supports both key-based cursors (key:value) and legacy numeric cursors
 *
 * @param items Array of items (must be sorted for key-based cursors)
 * @param options List options with optional prefix, cursor, and limit
 * @returns Paginated result with items, cursor, and completion flag
 */
export function listWithCursor(items, options = {}) {
    const { prefix = '', cursor, limit = 1000 } = options;
    // Apply prefix filter first
    let filteredItems = prefix ? listWithPrefix(items, prefix) : items;
    // Apply cursor if provided
    let startIndex = 0;
    if (cursor) {
        const parsed = decodeCursor(cursor);
        if (parsed.type === 'key') {
            // Key-based cursor: find first key greater than cursor value
            startIndex = binarySearchGreater(filteredItems, parsed.value, prefix);
        }
        else {
            // Legacy numeric cursor: use index directly
            startIndex = parsed.value;
        }
    }
    // Slice the results
    const results = filteredItems.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < filteredItems.length;
    return {
        items: results,
        cursor: hasMore && results.length > 0 ? encodeCursor(results[results.length - 1]) : undefined,
        list_complete: !hasMore,
    };
}
/**
 * Binary search to find the first index where key starts with prefix
 * Returns the index of the first matching key, or items.length if no match
 *
 * Time complexity: O(log n)
 *
 * @param sortedKeys Sorted array of keys
 * @param prefix Prefix to search for
 * @returns Index of first key matching prefix, or sortedKeys.length if not found
 */
export function binarySearchPrefix(sortedKeys, prefix) {
    if (sortedKeys.length === 0 || !prefix) {
        return 0;
    }
    let left = 0;
    let right = sortedKeys.length;
    // Find the leftmost position where a key could start with prefix
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        const key = sortedKeys[mid];
        if (key < prefix) {
            // Key is before prefix, search right
            left = mid + 1;
        }
        else if (key.startsWith(prefix)) {
            // Found a match, but keep searching left for first occurrence
            right = mid;
        }
        else {
            // Key doesn't start with prefix and is >= prefix
            // Check if it's after all possible prefix matches
            if (key > prefix && !key.startsWith(prefix)) {
                // We might have passed the prefix range
                right = mid;
            }
            else {
                left = mid + 1;
            }
        }
    }
    // Verify the result
    if (left < sortedKeys.length && sortedKeys[left].startsWith(prefix)) {
        return left;
    }
    return sortedKeys.length;
}
/**
 * Binary search to find the first index where key > target
 * Optionally respects prefix filtering for cursor+prefix combinations
 *
 * Time complexity: O(log n)
 *
 * @param sortedKeys Sorted array of keys
 * @param target Target key to compare against
 * @param prefix Optional prefix to respect during search
 * @returns Index of first key greater than target, or sortedKeys.length if none found
 */
export function binarySearchGreater(sortedKeys, target, prefix) {
    if (sortedKeys.length === 0) {
        return 0;
    }
    let left = 0;
    let right = sortedKeys.length;
    // If prefix is provided, start search from first matching prefix
    if (prefix) {
        left = binarySearchPrefix(sortedKeys, prefix);
        if (left === sortedKeys.length) {
            return sortedKeys.length;
        }
    }
    // Find the leftmost position where key > target
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        const key = sortedKeys[mid];
        // If prefix is specified, skip keys that don't match
        if (prefix && !key.startsWith(prefix)) {
            if (key < prefix) {
                left = mid + 1;
            }
            else {
                right = mid;
            }
            continue;
        }
        if (key <= target) {
            // Key is <= target, search right
            left = mid + 1;
        }
        else {
            // Key is > target, search left
            right = mid;
        }
    }
    // If prefix is specified, verify result is still within prefix
    if (prefix && left < sortedKeys.length && !sortedKeys[left].startsWith(prefix)) {
        return sortedKeys.length;
    }
    return left;
}
/**
 * Encode a key into a cursor string
 * Format: key:<value>
 *
 * @param key The key to encode as a cursor
 * @returns Encoded cursor string
 */
export function encodeCursor(key) {
    return `key:${key}`;
}
/**
 * Decode a cursor string into a typed cursor object
 * Supports both key-based cursors (key:value) and legacy numeric cursors
 *
 * @param cursor Cursor string to decode (undefined/null returns index 0)
 * @returns Parsed cursor with type and value
 */
export function decodeCursor(cursor) {
    if (!cursor) {
        return { type: 'index', value: 0 };
    }
    // Check for key-based cursor format
    if (cursor.startsWith('key:')) {
        return {
            type: 'key',
            value: cursor.slice(4), // Remove 'key:' prefix
        };
    }
    // Check for legacy numeric cursor
    const numericValue = parseInt(cursor, 10);
    if (!isNaN(numericValue)) {
        return {
            type: 'index',
            value: numericValue,
        };
    }
    // Default: treat as index 0 for invalid cursors
    return { type: 'index', value: 0 };
}
//# sourceMappingURL=list-utils.js.map