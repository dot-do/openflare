import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

const DOCS_PATH = join(process.cwd(), 'docs/quick-start.mdx')

// Average reading speed: ~200-250 words per minute
// For technical docs, use lower estimate: ~150 words per minute
const WORDS_PER_MINUTE = 150
const MAX_READING_TIME_MINUTES = 5

function getQuickStartContent(): string {
  if (!existsSync(DOCS_PATH)) {
    throw new Error(`Quick start documentation not found at ${DOCS_PATH}`)
  }
  return readFileSync(DOCS_PATH, 'utf-8')
}

function countWords(text: string): number {
  // Remove code blocks for more accurate reading time
  const withoutCodeBlocks = text.replace(/```[\s\S]*?```/g, '')
  // Count words
  const words = withoutCodeBlocks.trim().split(/\s+/).filter(word => word.length > 0)
  return words.length
}

describe('docs/quick-start.mdx completeness', () => {
  it('should contain npm install command', () => {
    const content = getQuickStartContent()

    // Check for npm install command (could be npm install, npm i, npm install -g, etc.)
    const hasNpmInstall = /npm\s+(install|i)\s+(-g\s+)?openflare/i.test(content)

    expect(hasNpmInstall).toBe(true)
  })

  it('should contain deploy command example', () => {
    const content = getQuickStartContent()

    // Check for deploy command (openflare deploy or similar)
    const hasDeployCommand = /openflare\s+deploy/i.test(content)

    expect(hasDeployCommand).toBe(true)
  })

  it('should contain verify/test step', () => {
    const content = getQuickStartContent()

    // Check for verification or testing instructions
    // Should include things like: verify, test, check, curl, http request, health check
    const verifyPatterns = [
      /##\s*(?:verify|verification|test|testing)/i,
      /curl\s+/i,
      /(?:verify|test|check)\s+(?:your|the)\s+(?:deployment|installation)/i,
      /health\s*check/i,
      /localhost:\d+/i,
      /http:\/\/.*:\d+/i,
    ]

    const hasVerifyStep = verifyPatterns.some(pattern => pattern.test(content))

    expect(hasVerifyStep).toBe(true)
  })

  it('should contain sample output', () => {
    const content = getQuickStartContent()

    // Check for sample output - typically shown as:
    // - Console output in code blocks with comments or output markers
    // - JSON response examples
    // - "Output:" or "Result:" sections
    // - Success messages
    const outputPatterns = [
      /output:/i,
      /result:/i,
      /response:/i,
      /returns?:/i,
      /\$\s+.*\n.*#.*output/i,  // shell command with output comment
      /```(?:json|text|output)/i,  // code block labeled as output
      /{".*":.*}/,  // JSON response
      /successfully\s+(?:deployed|installed|created)/i,
      /deployment\s+(?:complete|successful)/i,
    ]

    const hasSampleOutput = outputPatterns.some(pattern => pattern.test(content))

    expect(hasSampleOutput).toBe(true)
  })

  it('should have less than 5 minute reading time', () => {
    const content = getQuickStartContent()
    const wordCount = countWords(content)
    const readingTimeMinutes = wordCount / WORDS_PER_MINUTE

    expect(readingTimeMinutes).toBeLessThan(MAX_READING_TIME_MINUTES)
  })
})
