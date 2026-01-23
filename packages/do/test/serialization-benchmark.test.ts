/**
 * Benchmarks for serialization performance
 *
 * Issue: openflare-dsq
 *
 * These benchmarks measure the performance of the optimized serialize/deserialize
 * functions, focusing on:
 * - Fast path for primitive types
 * - Optimized circular reference detection
 * - Overall throughput for various data shapes
 *
 * @module @openflare/do/test/serialization-benchmark
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { serialize, deserialize, hasStructuredClone } from '../src/state/serialization.js';

/**
 * Simple benchmarking utility that measures operations per second
 */
function benchmark(name: string, fn: () => void, iterations: number = 10000): {
  name: string;
  opsPerSecond: number;
  avgTimeMs: number;
  totalTimeMs: number;
  iterations: number;
} {
  // Warmup
  for (let i = 0; i < Math.min(100, iterations / 10); i++) {
    fn();
  }

  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  const totalTimeMs = performance.now() - start;
  const avgTimeMs = totalTimeMs / iterations;
  const opsPerSecond = Math.round(1000 / avgTimeMs);

  return { name, opsPerSecond, avgTimeMs, totalTimeMs, iterations };
}

describe('Serialization Performance Benchmarks', () => {
  // Report structuredClone availability
  beforeAll(() => {
    console.log(`\nstructuredClone available: ${hasStructuredClone}`);
    console.log('---');
  });

  describe('Primitive Type Fast Paths', () => {
    it('should benchmark null serialization', () => {
      const result = benchmark('serialize(null)', () => serialize(null));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(100000); // Should be very fast
    });

    it('should benchmark undefined serialization', () => {
      const result = benchmark('serialize(undefined)', () => serialize(undefined));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(100000);
    });

    it('should benchmark boolean serialization', () => {
      const resultTrue = benchmark('serialize(true)', () => serialize(true));
      const resultFalse = benchmark('serialize(false)', () => serialize(false));
      console.log(`${resultTrue.name}: ${resultTrue.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultFalse.name}: ${resultFalse.opsPerSecond.toLocaleString()} ops/sec`);
      expect(resultTrue.opsPerSecond).toBeGreaterThan(100000);
      expect(resultFalse.opsPerSecond).toBeGreaterThan(100000);
    });

    it('should benchmark small integer serialization (cached)', () => {
      const result0 = benchmark('serialize(0)', () => serialize(0));
      const result42 = benchmark('serialize(42)', () => serialize(42));
      const result999 = benchmark('serialize(999)', () => serialize(999));
      console.log(`${result0.name}: ${result0.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${result42.name}: ${result42.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${result999.name}: ${result999.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result42.opsPerSecond).toBeGreaterThan(100000);
    });

    it('should benchmark large integer serialization', () => {
      const result = benchmark('serialize(1000000)', () => serialize(1000000));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(50000);
    });

    it('should benchmark special number serialization', () => {
      const resultNaN = benchmark('serialize(NaN)', () => serialize(NaN));
      const resultInf = benchmark('serialize(Infinity)', () => serialize(Infinity));
      const resultNegInf = benchmark('serialize(-Infinity)', () => serialize(-Infinity));
      console.log(`${resultNaN.name}: ${resultNaN.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultInf.name}: ${resultInf.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultNegInf.name}: ${resultNegInf.opsPerSecond.toLocaleString()} ops/sec`);
      expect(resultNaN.opsPerSecond).toBeGreaterThan(100000);
    });

    it('should benchmark string serialization', () => {
      const resultShort = benchmark('serialize("hello")', () => serialize('hello'));
      const longStr = 'a'.repeat(1000);
      const resultLong = benchmark('serialize(1000-char string)', () => serialize(longStr));
      console.log(`${resultShort.name}: ${resultShort.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultLong.name}: ${resultLong.opsPerSecond.toLocaleString()} ops/sec`);
      expect(resultShort.opsPerSecond).toBeGreaterThan(50000);
    });

    it('should benchmark bigint serialization', () => {
      const result = benchmark('serialize(BigInt(123456789))', () => serialize(BigInt(123456789)));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(50000);
    });
  });

  describe('Complex Type Serialization', () => {
    it('should benchmark Date serialization', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const result = benchmark('serialize(Date)', () => serialize(date));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark Map serialization', () => {
      const map = new Map([['a', 1], ['b', 2], ['c', 3]]);
      const result = benchmark('serialize(Map)', () => serialize(map));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark Set serialization', () => {
      const set = new Set([1, 2, 3, 4, 5]);
      const result = benchmark('serialize(Set)', () => serialize(set));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark Uint8Array serialization', () => {
      const arr = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      const result = benchmark('serialize(Uint8Array)', () => serialize(arr));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });
  });

  describe('Object Serialization', () => {
    it('should benchmark small object serialization', () => {
      const obj = { a: 1, b: 2, c: 'hello' };
      const result = benchmark('serialize({a,b,c})', () => serialize(obj));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark nested object serialization', () => {
      const obj = {
        level1: {
          level2: {
            level3: {
              value: 'deep'
            }
          }
        }
      };
      const result = benchmark('serialize(nested-3-levels)', () => serialize(obj));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(5000);
    });

    it('should benchmark array serialization', () => {
      const arr = Array.from({ length: 100 }, (_, i) => i);
      const result = benchmark('serialize(array-100)', () => serialize(arr));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(5000);
    });

    it('should benchmark mixed array serialization', () => {
      const arr = [1, 'two', { three: 3 }, [4, 5], true, null];
      const result = benchmark('serialize(mixed-array)', () => serialize(arr));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark DAG structure (shared references)', () => {
      const shared = { id: 'shared', data: [1, 2, 3] };
      const dag = {
        ref1: shared,
        ref2: shared,
        nested: { ref3: shared }
      };
      const result = benchmark('serialize(DAG)', () => serialize(dag));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(5000);
    });
  });

  describe('Deserialization Performance', () => {
    it('should benchmark primitive deserialization', () => {
      const nullJson = serialize(null);
      const boolJson = serialize(true);
      const numJson = serialize(42);
      const strJson = serialize('hello');

      const resultNull = benchmark('deserialize(null)', () => deserialize(nullJson));
      const resultBool = benchmark('deserialize(bool)', () => deserialize(boolJson));
      const resultNum = benchmark('deserialize(num)', () => deserialize(numJson));
      const resultStr = benchmark('deserialize(str)', () => deserialize(strJson));

      console.log(`${resultNull.name}: ${resultNull.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultBool.name}: ${resultBool.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultNum.name}: ${resultNum.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultStr.name}: ${resultStr.opsPerSecond.toLocaleString()} ops/sec`);

      expect(resultNull.opsPerSecond).toBeGreaterThan(50000);
    });

    it('should benchmark special type deserialization', () => {
      const dateJson = serialize(new Date('2024-01-15'));
      const mapJson = serialize(new Map([['a', 1]]));
      const setJson = serialize(new Set([1, 2, 3]));

      const resultDate = benchmark('deserialize(Date)', () => deserialize(dateJson));
      const resultMap = benchmark('deserialize(Map)', () => deserialize(mapJson));
      const resultSet = benchmark('deserialize(Set)', () => deserialize(setJson));

      console.log(`${resultDate.name}: ${resultDate.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultMap.name}: ${resultMap.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${resultSet.name}: ${resultSet.opsPerSecond.toLocaleString()} ops/sec`);

      expect(resultDate.opsPerSecond).toBeGreaterThan(10000);
    });

    it('should benchmark object deserialization', () => {
      const objJson = serialize({ a: 1, b: 'hello', c: [1, 2, 3] });
      const result = benchmark('deserialize(object)', () => deserialize(objJson));
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(10000);
    });
  });

  describe('Circular Reference Detection Performance', () => {
    it('should benchmark deep object without circular refs', () => {
      // Create a deep but non-circular structure
      const createDeep = (depth: number): object => {
        if (depth === 0) return { value: 'leaf' };
        return { child: createDeep(depth - 1) };
      };

      const deep10 = createDeep(10);
      const deep50 = createDeep(50);

      const result10 = benchmark('serialize(depth-10)', () => serialize(deep10), 5000);
      const result50 = benchmark('serialize(depth-50)', () => serialize(deep50), 2000);

      console.log(`${result10.name}: ${result10.opsPerSecond.toLocaleString()} ops/sec`);
      console.log(`${result50.name}: ${result50.opsPerSecond.toLocaleString()} ops/sec`);

      expect(result10.opsPerSecond).toBeGreaterThan(1000);
    });

    it('should benchmark wide object without circular refs', () => {
      // Create a wide but shallow structure
      const wide: Record<string, number> = {};
      for (let i = 0; i < 100; i++) {
        wide[`key${i}`] = i;
      }

      const result = benchmark('serialize(width-100)', () => serialize(wide), 5000);
      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(1000);
    });

    it('should quickly detect circular reference and throw', () => {
      const circular: Record<string, unknown> = { name: 'test' };
      circular.self = circular;

      // Measure time to detect circular reference
      let errorCount = 0;
      const iterations = 1000;
      const start = performance.now();

      for (let i = 0; i < iterations; i++) {
        try {
          serialize(circular);
        } catch {
          errorCount++;
        }
      }

      const totalTimeMs = performance.now() - start;
      const avgTimeMs = totalTimeMs / iterations;
      const opsPerSecond = Math.round(1000 / avgTimeMs);

      console.log(`Circular reference detection: ${opsPerSecond.toLocaleString()} ops/sec`);
      expect(errorCount).toBe(iterations);
      expect(opsPerSecond).toBeGreaterThan(10000); // Should be fast to detect
    });
  });

  describe('Roundtrip Performance', () => {
    it('should benchmark full serialize/deserialize roundtrip', () => {
      const testData = {
        id: 12345,
        name: 'Test Object',
        timestamp: new Date('2024-01-15T12:00:00Z'),
        tags: new Set(['tag1', 'tag2', 'tag3']),
        metadata: new Map([['key1', 'value1'], ['key2', 'value2']]),
        nested: {
          array: [1, 2, 3, 4, 5],
          binary: new Uint8Array([0xFF, 0x00, 0xFF]),
        },
        nullable: null,
        special: {
          nan: NaN,
          inf: Infinity,
          negInf: -Infinity,
          bigNum: BigInt('9007199254740993'),
        },
      };

      const result = benchmark('roundtrip(complex)', () => {
        const json = serialize(testData);
        deserialize(json);
      }, 5000);

      console.log(`${result.name}: ${result.opsPerSecond.toLocaleString()} ops/sec`);
      expect(result.opsPerSecond).toBeGreaterThan(1000);
    });
  });

  describe('Comparison Summary', () => {
    it('should generate summary of all benchmarks', () => {
      const benchmarks: { name: string; opsPerSecond: number }[] = [];

      // Run all key benchmarks
      benchmarks.push(benchmark('null', () => serialize(null)));
      benchmarks.push(benchmark('boolean', () => serialize(true)));
      benchmarks.push(benchmark('small-int', () => serialize(42)));
      benchmarks.push(benchmark('string', () => serialize('hello')));
      benchmarks.push(benchmark('bigint', () => serialize(BigInt(123))));
      benchmarks.push(benchmark('Date', () => serialize(new Date())));
      benchmarks.push(benchmark('small-object', () => serialize({ a: 1, b: 2 })));
      benchmarks.push(benchmark('array-10', () => serialize([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])));

      console.log('\n=== Serialization Performance Summary ===');
      console.log('Type           | Ops/sec');
      console.log('---------------|---------------');

      for (const b of benchmarks) {
        const name = b.name.padEnd(14);
        const ops = b.opsPerSecond.toLocaleString().padStart(13);
        console.log(`${name} | ${ops}`);
      }

      // All benchmarks should be reasonably fast
      for (const b of benchmarks) {
        expect(b.opsPerSecond).toBeGreaterThan(1000);
      }
    });
  });
});
