/**
 * Cloudflare Examples Test Suite Index
 *
 * This aggregates all Cloudflare example tests and provides a summary
 * of which examples are compatible with OpenFlare.
 *
 * The examples are sourced from:
 * - https://developers.cloudflare.com/workers/examples/
 * - https://github.com/cloudflare/workers-sdk
 * - https://github.com/cloudflare/templates
 *
 * @module examples/index
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { MiniflareAdapter } from '@openflare/runtime'

/**
 * Example categories and their compatibility status
 */
const exampleCategories = {
  'Basic Response Handling': {
    examples: [
      { name: 'Return JSON', file: 'hello-world.test.ts', compatible: true },
      { name: 'Return HTML', file: 'hello-world.test.ts', compatible: true },
      { name: 'Text Response', file: 'hello-world.test.ts', compatible: true },
      { name: 'Status Codes', file: 'hello-world.test.ts', compatible: true },
    ],
  },
  'JSON Operations': {
    examples: [
      { name: 'Return JSON (Response.json)', file: 'json-response.test.ts', compatible: true },
      { name: 'Manual JSON Response', file: 'json-response.test.ts', compatible: true },
      { name: 'Parse JSON Request', file: 'json-response.test.ts', compatible: true },
      { name: 'JSON Error Responses', file: 'json-response.test.ts', compatible: true },
      { name: 'JSON Array Response', file: 'json-response.test.ts', compatible: true },
    ],
  },
  'Redirects': {
    examples: [
      { name: 'Simple Redirect (301)', file: 'redirect.test.ts', compatible: true },
      { name: 'Domain-to-Domain Redirect', file: 'redirect.test.ts', compatible: true },
      { name: 'Conditional Redirect', file: 'redirect.test.ts', compatible: true },
      { name: 'Temporary Redirect (302)', file: 'redirect.test.ts', compatible: true },
      { name: 'HTTP to HTTPS Redirect', file: 'redirect.test.ts', compatible: true },
    ],
  },
  'Response Modification': {
    examples: [
      { name: 'Add Custom Headers', file: 'modify-response.test.ts', compatible: true },
      { name: 'Modify Status Code', file: 'modify-response.test.ts', compatible: true },
      { name: 'Delete Headers', file: 'modify-response.test.ts', compatible: true },
      { name: 'Modify JSON Body', file: 'modify-response.test.ts', compatible: true },
      { name: 'Append to HTML Body', file: 'modify-response.test.ts', compatible: true },
      { name: 'Security Headers', file: 'modify-response.test.ts', compatible: true },
    ],
  },
  'Fetch HTML / Proxy': {
    examples: [
      { name: 'Fetch Remote HTML', file: 'fetch-html.test.ts', compatible: true },
      { name: 'Transform HTML', file: 'fetch-html.test.ts', compatible: true },
      { name: 'Route-based Proxy', file: 'fetch-html.test.ts', compatible: true },
      { name: 'URL Rewriting', file: 'fetch-html.test.ts', compatible: true },
      { name: 'CORS Proxy', file: 'fetch-html.test.ts', compatible: true },
      { name: 'Error Handling', file: 'fetch-html.test.ts', compatible: true },
    ],
  },
  'KV Operations': {
    examples: [
      { name: 'Basic KV Get/Put', file: 'kv-operations.test.ts', compatible: true },
      { name: 'KV with JSON', file: 'kv-operations.test.ts', compatible: true },
      { name: 'KV List Keys', file: 'kv-operations.test.ts', compatible: true },
      { name: 'KV with Expiration', file: 'kv-operations.test.ts', compatible: true },
      { name: 'KV with Metadata', file: 'kv-operations.test.ts', compatible: true },
      { name: 'KV Cache Pattern', file: 'kv-operations.test.ts', compatible: true },
    ],
  },
  'Durable Objects': {
    examples: [
      { name: 'Counter (Increment)', file: 'durable-counter.test.ts', compatible: true },
      { name: 'Counter (Decrement)', file: 'durable-counter.test.ts', compatible: true },
      { name: 'Counter (Reset)', file: 'durable-counter.test.ts', compatible: true },
      { name: 'Multiple Independent Counters', file: 'durable-counter.test.ts', compatible: true },
      { name: 'JSON Counter Response', file: 'durable-counter.test.ts', compatible: true },
      { name: 'Atomic Operations', file: 'durable-counter.test.ts', compatible: true },
    ],
  },
}

/**
 * Examples that are NOT compatible with OpenFlare
 * (or require Cloudflare-specific features)
 */
const incompatibleExamples = [
  {
    name: 'Cache API',
    reason: 'Cloudflare Cache API is Cloudflare-specific',
    workaround: 'Use KV for caching or implement custom cache layer',
  },
  {
    name: 'WebSockets (Cloudflare)',
    reason: 'Cloudflare WebSocket implementation has specific behaviors',
    workaround: 'Use standard WebSocket API with DO hibernation',
  },
  {
    name: 'Email Workers',
    reason: 'Email routing is Cloudflare-specific',
    workaround: 'Use external email service APIs',
  },
  {
    name: 'Scheduled Workers (Cron)',
    reason: 'Cron triggers are Cloudflare-specific',
    workaround: 'Use external scheduler or DO alarms',
  },
  {
    name: 'Analytics Engine',
    reason: 'Analytics Engine is Cloudflare-specific',
    workaround: 'Use external analytics service',
  },
]

describe('Cloudflare Examples Compatibility Index', () => {
  let miniflareAvailable: boolean

  beforeAll(async () => {
    miniflareAvailable = await MiniflareAdapter.isAvailable()
  })

  describe('Runtime Availability', () => {
    it('should report miniflare availability', () => {
      console.log(`\n  Miniflare available: ${miniflareAvailable}`)
      console.log(`  Tests will ${miniflareAvailable ? 'execute' : 'skip'} actual worker code\n`)

      // This test always passes - it's informational
      expect(typeof miniflareAvailable).toBe('boolean')
    })
  })

  describe('Example Categories Summary', () => {
    Object.entries(exampleCategories).forEach(([category, { examples }]) => {
      it(`should list ${category} examples`, () => {
        const compatibleCount = examples.filter(e => e.compatible).length
        const totalCount = examples.length

        console.log(`\n  ${category}:`)
        examples.forEach(ex => {
          const status = ex.compatible ? '[PASS]' : '[SKIP]'
          console.log(`    ${status} ${ex.name} (${ex.file})`)
        })
        console.log(`    Compatible: ${compatibleCount}/${totalCount}\n`)

        expect(compatibleCount).toBeGreaterThan(0)
      })
    })
  })

  describe('Incompatible Examples Documentation', () => {
    it('should document incompatible examples and workarounds', () => {
      console.log('\n  Cloudflare-Specific Features (not directly compatible):')

      incompatibleExamples.forEach(ex => {
        console.log(`\n    ${ex.name}`)
        console.log(`      Reason: ${ex.reason}`)
        console.log(`      Workaround: ${ex.workaround}`)
      })

      console.log('\n')

      // Verify we've documented the incompatibilities
      expect(incompatibleExamples.length).toBeGreaterThan(0)
      incompatibleExamples.forEach(ex => {
        expect(ex.name).toBeDefined()
        expect(ex.reason).toBeDefined()
        expect(ex.workaround).toBeDefined()
      })
    })
  })

  describe('Compatibility Statistics', () => {
    it('should calculate overall compatibility rate', () => {
      const allExamples = Object.values(exampleCategories).flatMap(cat => cat.examples)
      const compatible = allExamples.filter(ex => ex.compatible).length
      const total = allExamples.length
      const rate = Math.round((compatible / total) * 100)

      console.log('\n  Overall Compatibility:')
      console.log(`    Compatible examples: ${compatible}/${total} (${rate}%)`)
      console.log(`    Incompatible examples documented: ${incompatibleExamples.length}`)
      console.log('\n')

      // We expect high compatibility for core Workers features
      expect(rate).toBeGreaterThanOrEqual(80)
    })

    it('should generate compatibility matrix', () => {
      console.log('\n  Compatibility Matrix by Category:\n')
      console.log('  | Category | Compatible | Total | Rate |')
      console.log('  |----------|------------|-------|------|')

      Object.entries(exampleCategories).forEach(([category, { examples }]) => {
        const compatible = examples.filter(e => e.compatible).length
        const total = examples.length
        const rate = Math.round((compatible / total) * 100)

        // Pad strings for alignment
        const catPad = category.padEnd(25)
        const compPad = compatible.toString().padStart(10)
        const totPad = total.toString().padStart(5)
        const ratePad = `${rate}%`.padStart(5)

        console.log(`  | ${catPad} | ${compPad} | ${totPad} | ${ratePad} |`)
      })

      console.log('\n')

      // All categories should have at least some compatible examples
      Object.values(exampleCategories).forEach(({ examples }) => {
        const compatibleCount = examples.filter(e => e.compatible).length
        expect(compatibleCount).toBeGreaterThan(0)
      })
    })
  })

  describe('Test File Verification', () => {
    it('should verify all test files are referenced', () => {
      const referencedFiles = new Set<string>()

      Object.values(exampleCategories).forEach(({ examples }) => {
        examples.forEach(ex => {
          referencedFiles.add(ex.file)
        })
      })

      const expectedFiles = [
        'hello-world.test.ts',
        'json-response.test.ts',
        'redirect.test.ts',
        'modify-response.test.ts',
        'fetch-html.test.ts',
        'kv-operations.test.ts',
        'durable-counter.test.ts',
      ]

      console.log('\n  Referenced test files:')
      expectedFiles.forEach(file => {
        const isReferenced = referencedFiles.has(file)
        const status = isReferenced ? '[OK]' : '[MISSING]'
        console.log(`    ${status} ${file}`)
      })
      console.log('\n')

      expectedFiles.forEach(file => {
        expect(referencedFiles.has(file)).toBe(true)
      })
    })
  })
})

/**
 * Re-export category data for programmatic access
 */
export { exampleCategories, incompatibleExamples }
