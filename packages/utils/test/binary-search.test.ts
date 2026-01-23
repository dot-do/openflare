import { describe, it, expect } from 'vitest'
import { binarySearchGreater, binarySearchPrefix } from '../src/binary-search.js'

describe('binarySearchGreater', () => {
  it('should find first index greater than target', () => {
    const keys = ['a', 'b', 'c', 'd', 'e']
    expect(binarySearchGreater(keys, 'b')).toBe(2) // index of 'c'
    expect(binarySearchGreater(keys, 'a')).toBe(1) // index of 'b'
    expect(binarySearchGreater(keys, 'd')).toBe(4) // index of 'e'
  })

  it('should return array length when target is greater than all', () => {
    const keys = ['a', 'b', 'c']
    expect(binarySearchGreater(keys, 'z')).toBe(3)
  })

  it('should return 0 when target is less than all', () => {
    const keys = ['b', 'c', 'd']
    expect(binarySearchGreater(keys, 'a')).toBe(0)
  })

  it('should handle empty array', () => {
    expect(binarySearchGreater([], 'a')).toBe(0)
  })

  it('should handle single element array', () => {
    const keys = ['b']
    expect(binarySearchGreater(keys, 'a')).toBe(0)
    expect(binarySearchGreater(keys, 'b')).toBe(1)
    expect(binarySearchGreater(keys, 'c')).toBe(1)
  })

  it('should respect prefix constraint', () => {
    const keys = ['aa', 'ab', 'ac', 'ba', 'bb']
    // Looking for index after 'ab' with prefix 'a'
    // Should return 2 (index of 'ac')
    expect(binarySearchGreater(keys, 'ab', 'a')).toBe(2)
  })

  it('should fallback to binarySearchPrefix when result does not match prefix', () => {
    const keys = ['aa', 'ab', 'ba', 'bb']
    // Looking for index after 'ab' with prefix 'a'
    // The next key 'ba' does not start with 'a'
    // Should return the start of 'a' prefix (which is still valid)
    expect(binarySearchGreater(keys, 'ab', 'a')).toBe(0)
  })
})

describe('binarySearchPrefix', () => {
  it('should find first index with prefix', () => {
    const keys = ['apple', 'banana', 'berry', 'cherry']
    expect(binarySearchPrefix(keys, 'b')).toBe(1) // index of 'banana'
    expect(binarySearchPrefix(keys, 'c')).toBe(3) // index of 'cherry'
    expect(binarySearchPrefix(keys, 'a')).toBe(0) // index of 'apple'
  })

  it('should return correct index when prefix not found', () => {
    const keys = ['apple', 'cherry', 'date']
    // 'b' would be between 'apple' and 'cherry'
    expect(binarySearchPrefix(keys, 'b')).toBe(1)
  })

  it('should handle empty array', () => {
    expect(binarySearchPrefix([], 'a')).toBe(0)
  })

  it('should handle single element array', () => {
    const keys = ['banana']
    expect(binarySearchPrefix(keys, 'a')).toBe(0)
    expect(binarySearchPrefix(keys, 'b')).toBe(0)
    expect(binarySearchPrefix(keys, 'c')).toBe(1)
  })

  it('should find correct position for multi-character prefix', () => {
    const keys = ['app', 'apple', 'application', 'banana', 'berry']
    expect(binarySearchPrefix(keys, 'app')).toBe(0)
    expect(binarySearchPrefix(keys, 'appl')).toBe(1)
    expect(binarySearchPrefix(keys, 'ban')).toBe(3)
  })

  it('should work with key-like prefixes', () => {
    const keys = ['user:1', 'user:10', 'user:2', 'user:3']
    expect(binarySearchPrefix(keys, 'user:')).toBe(0)
    expect(binarySearchPrefix(keys, 'user:2')).toBe(2)
  })
})
