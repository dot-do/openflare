/**
 * Serialization Utilities for DoSQL Storage Backend
 *
 * Provides JSON-based serialization with support for special JavaScript types:
 * - undefined, NaN, Infinity, -Infinity
 * - BigInt, Date, Uint8Array, ArrayBuffer
 * - Map, Set
 * - Circular reference detection
 *
 * Performance optimizations:
 * - Fast path for primitive types (no object traversal)
 * - Optimized circular reference detection using stack-based iteration
 * - structuredClone compatibility check for supported environments
 *
 * @module @openflare/do/state/serialization
 */
/** Type marker for serialized special values */
export interface TypedValue {
    __type: string;
    value?: unknown;
}
/**
 * Check for circular references in a value using WeakSet to track visited objects.
 * Throws an error if a circular reference is detected.
 *
 * Optimizations:
 * - Early return for primitives and special types
 * - Uses iterative approach with explicit stack for deep objects to avoid stack overflow
 * - Reuses WeakSet across iterations
 */
export declare function checkCircularReferences(value: unknown, visited?: WeakSet<object>, path?: string): void;
/**
 * Check if structuredClone is available and can be used for deep cloning.
 * structuredClone throws on circular references with a DataCloneError,
 * which can be used as an alternative detection method.
 *
 * Note: We don't use structuredClone for serialization because:
 * 1. It doesn't produce JSON strings (our storage format)
 * 2. It has different type support (handles more types but not bigint pre-2024)
 * 3. Our custom format handles special JS values (NaN, Infinity, undefined in objects)
 *
 * However, structuredClone CAN be used to validate that a value is serializable
 * when the environment supports it, as a fast pre-check before our custom serialization.
 */
export declare const hasStructuredClone: boolean;
/**
 * Serialize a JavaScript value for storage.
 *
 * Performance optimizations:
 * - Fast path for null, undefined, booleans (pre-computed strings)
 * - Fast path for small integers (0-999) using cached strings
 * - Fast path for special number values (NaN, Infinity)
 * - Fast path for bigint (direct string conversion)
 * - Optimized circular reference detection before stringify
 */
export declare function serialize(value: unknown): string;
/**
 * Deserialize a stored JSON string back to JavaScript.
 */
export declare function deserialize<T>(json: string): T;
//# sourceMappingURL=serialization.d.ts.map