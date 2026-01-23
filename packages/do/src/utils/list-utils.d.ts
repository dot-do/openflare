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
 * Options for list operations
 */
export interface ListOptions {
    /** Filter keys by prefix */
    prefix?: string;
    /** Cursor for pagination (key-based or numeric) */
    cursor?: string;
    /** Maximum number of items to return */
    limit?: number;
}
/**
 * Result of a list operation
 */
export interface ListResult<T> {
    /** The list of items (keys or objects) */
    items: T[];
    /** Cursor for next page (undefined if no more results) */
    cursor?: string;
    /** True if all matching items have been returned */
    list_complete: boolean;
}
/**
 * Parsed cursor type
 */
export interface CursorType {
    /** Type of cursor */
    type: 'key' | 'index';
    /** Cursor value */
    value: string | number;
}
/**
 * Filter items by prefix using simple array filter
 * For sorted arrays, consider using binarySearchPrefix for better performance
 *
 * @param items Array of items to filter
 * @param prefix Prefix to match (empty string returns all items)
 * @returns Filtered array of items matching the prefix
 */
export declare function listWithPrefix<T extends string>(items: T[], prefix?: string): T[];
/**
 * Paginate items with cursor support
 * Supports both key-based cursors (key:value) and legacy numeric cursors
 *
 * @param items Array of items (must be sorted for key-based cursors)
 * @param options List options with optional prefix, cursor, and limit
 * @returns Paginated result with items, cursor, and completion flag
 */
export declare function listWithCursor<T extends string>(items: T[], options?: ListOptions): ListResult<T>;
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
export declare function binarySearchPrefix(sortedKeys: string[], prefix: string): number;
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
export declare function binarySearchGreater(sortedKeys: string[], target: string, prefix?: string): number;
/**
 * Encode a key into a cursor string
 * Format: key:<value>
 *
 * @param key The key to encode as a cursor
 * @returns Encoded cursor string
 */
export declare function encodeCursor(key: string): string;
/**
 * Decode a cursor string into a typed cursor object
 * Supports both key-based cursors (key:value) and legacy numeric cursors
 *
 * @param cursor Cursor string to decode (undefined/null returns index 0)
 * @returns Parsed cursor with type and value
 */
export declare function decodeCursor(cursor: string | undefined | null): CursorType;
//# sourceMappingURL=list-utils.d.ts.map