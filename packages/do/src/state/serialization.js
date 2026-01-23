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
/**
 * Check if a value is a primitive type that doesn't need circular reference checking.
 * This is a fast path optimization to avoid unnecessary object traversal.
 */
function isPrimitive(value) {
    if (value === null || value === undefined) {
        return true;
    }
    const type = typeof value;
    return type === 'string' || type === 'number' || type === 'boolean' || type === 'bigint' || type === 'symbol';
}
/**
 * Check if value is a special serializable type that gets converted to plain objects.
 * These types don't cause circular reference issues with our custom replacer.
 */
function isSpecialSerializableType(value) {
    return (value instanceof Date ||
        value instanceof Map ||
        value instanceof Set ||
        value instanceof Uint8Array ||
        value instanceof ArrayBuffer);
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
export function checkCircularReferences(value, visited = new WeakSet(), path = 'root') {
    // Fast path: primitives don't have circular references
    if (isPrimitive(value)) {
        return;
    }
    // Fast path: special types are serialized differently
    if (isSpecialSerializableType(value)) {
        return;
    }
    const stack = [];
    let current = value;
    let currentPath = path;
    // Process the root object
    const processObject = (obj, objPath) => {
        if (visited.has(obj)) {
            throw new Error(`Circular reference detected at path: ${objPath}`);
        }
        visited.add(obj);
        return true;
    };
    // Initial processing
    if (typeof current === 'object' && current !== null) {
        processObject(current, currentPath);
        const isArr = Array.isArray(current);
        const keys = isArr
            ? Array.from({ length: current.length }, (_, i) => i)
            : Object.keys(current);
        if (keys.length > 0) {
            stack.push({
                value: current,
                path: currentPath,
                keys: keys,
                index: 0,
                isArray: isArr,
            });
        }
    }
    while (stack.length > 0) {
        const frame = stack[stack.length - 1];
        if (frame.index >= frame.keys.length) {
            // Done processing this object, remove from visited (allows DAG)
            visited.delete(frame.value);
            stack.pop();
            continue;
        }
        const key = frame.keys[frame.index];
        frame.index++;
        const childValue = frame.isArray
            ? frame.value[key]
            : frame.value[key];
        const childPath = frame.isArray ? `${frame.path}[${key}]` : `${frame.path}.${key}`;
        // Skip primitives and special types
        if (isPrimitive(childValue) || isSpecialSerializableType(childValue)) {
            continue;
        }
        if (typeof childValue === 'object' && childValue !== null) {
            processObject(childValue, childPath);
            const isChildArray = Array.isArray(childValue);
            const childKeys = isChildArray
                ? Array.from({ length: childValue.length }, (_, i) => i)
                : Object.keys(childValue);
            if (childKeys.length > 0) {
                stack.push({
                    value: childValue,
                    path: childPath,
                    keys: childKeys,
                    index: 0,
                    isArray: isChildArray,
                });
            }
            else {
                // Empty object/array, remove from visited immediately
                visited.delete(childValue);
            }
        }
    }
}
/**
 * Pre-computed JSON strings for special primitive values.
 * Avoids object allocation and JSON.stringify overhead for common cases.
 */
const SPECIAL_VALUES = {
    null: 'null',
    undefined: '{"__type":"undefined"}',
    NaN: '{"__type":"NaN"}',
    Infinity: '{"__type":"Infinity"}',
    negInfinity: '{"__type":"-Infinity"}',
    true: 'true',
    false: 'false',
};
/**
 * Cache for small integer serialization (0-999).
 * Avoids JSON.stringify overhead for common numeric values.
 */
const SMALL_INT_CACHE = [];
for (let i = 0; i <= 999; i++) {
    SMALL_INT_CACHE[i] = String(i);
}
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
export const hasStructuredClone = typeof globalThis.structuredClone === 'function';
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
export function serialize(value) {
    // Fast path: null
    if (value === null)
        return SPECIAL_VALUES.null;
    // Fast path: undefined
    if (value === undefined)
        return SPECIAL_VALUES.undefined;
    const type = typeof value;
    // Fast path: booleans (pre-computed strings)
    if (type === 'boolean') {
        return value ? SPECIAL_VALUES.true : SPECIAL_VALUES.false;
    }
    // Fast path: strings (direct JSON.stringify, no replacer needed)
    if (type === 'string') {
        return JSON.stringify(value);
    }
    // Fast path: numbers with special value handling
    if (type === 'number') {
        const num = value;
        // Special values first (most specific checks)
        if (Number.isNaN(num))
            return SPECIAL_VALUES.NaN;
        if (num === Infinity)
            return SPECIAL_VALUES.Infinity;
        if (num === -Infinity)
            return SPECIAL_VALUES.negInfinity;
        // Fast path for small non-negative integers (very common case)
        if (Number.isInteger(num) && num >= 0 && num <= 999) {
            return SMALL_INT_CACHE[num];
        }
        // Regular number serialization
        return JSON.stringify(num);
    }
    // Fast path: bigint (no JSON.stringify needed)
    if (type === 'bigint') {
        return `{"__type":"bigint","value":"${value.toString()}"}`;
    }
    // Complex types: check for circular references before attempting to stringify
    checkCircularReferences(value);
    // Use JSON.stringify with custom replacer for complex types
    return JSON.stringify(value, replacer);
}
/**
 * JSON replacer function for handling special JavaScript types.
 * Extracted to avoid creating a new function on every serialize call.
 */
function replacer(_key, v) {
    if (v === undefined)
        return { __type: 'undefined' };
    if (typeof v === 'number') {
        if (Number.isNaN(v))
            return { __type: 'NaN' };
        if (v === Infinity)
            return { __type: 'Infinity' };
        if (v === -Infinity)
            return { __type: '-Infinity' };
    }
    if (typeof v === 'bigint')
        return { __type: 'bigint', value: v.toString() };
    // Date serialization
    if (v instanceof Date)
        return { __type: 'Date', value: v.toISOString() };
    // TypedArray serialization
    if (v instanceof Uint8Array) {
        return { __type: 'Uint8Array', value: Array.from(v) };
    }
    if (v instanceof ArrayBuffer) {
        return { __type: 'ArrayBuffer', value: Array.from(new Uint8Array(v)) };
    }
    // Collection serialization
    if (v instanceof Map) {
        return { __type: 'Map', value: Array.from(v.entries()) };
    }
    if (v instanceof Set) {
        return { __type: 'Set', value: Array.from(v) };
    }
    return v;
}
/**
 * Deserialize a stored JSON string back to JavaScript.
 */
export function deserialize(json) {
    return JSON.parse(json, (_, v) => {
        if (v && typeof v === 'object' && '__type' in v) {
            const typed = v;
            switch (typed.__type) {
                case 'undefined':
                    return undefined;
                case 'NaN':
                    return NaN;
                case 'Infinity':
                    return Infinity;
                case '-Infinity':
                    return -Infinity;
                case 'bigint':
                    return BigInt(typed.value);
                case 'Date':
                    return new Date(typed.value);
                case 'Uint8Array':
                    return new Uint8Array(typed.value);
                case 'ArrayBuffer':
                    return new Uint8Array(typed.value).buffer;
                case 'Map':
                    return new Map(typed.value);
                case 'Set':
                    return new Set(typed.value);
            }
        }
        return v;
    });
}
//# sourceMappingURL=serialization.js.map