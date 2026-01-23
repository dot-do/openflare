/**
 * Conformance Reporter
 *
 * Generates conformance reports comparing OpenFlare and Cloudflare test results.
 * Supports multiple output formats: JSON, Markdown, and console table.
 *
 * @module
 */

import type { TestCaseResult, TestFileResult } from '../expectations/index.js'
import type { TestTarget, TargetResult, TargetComparison } from '../runners/index.js'

/**
 * Result from a single conformance test comparison
 */
export interface ConformanceTestResult {
  /** Test name/description */
  name: string
  /** Result from the primary target (typically OpenFlare) */
  openflare: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }
  /** Result from the comparison target (Cloudflare/Miniflare) */
  comparison: { status: 'pass' | 'fail' | 'error' | 'skip'; message?: string; value?: unknown }
  /** Whether results match between targets */
  matches: boolean
}

/**
 * Summary of conformance test results
 */
export interface ConformanceReport {
  /** Timestamp when the report was generated */
  timestamp: string
  /** Primary target name */
  primaryTarget: TestTarget | string
  /** Comparison target name */
  comparisonTarget: TestTarget | string
  /** Summary statistics */
  summary: {
    /** Total number of tests run */
    total: number
    /** Tests that passed on both targets */
    bothPass: number
    /** Tests that failed on both targets */
    bothFail: number
    /** Tests that pass on OpenFlare but fail on comparison target */
    openflareOnly: number
    /** Tests that pass on comparison target but fail on OpenFlare */
    cloudflareOnly: number
    /** Tests where results matched (pass-pass or fail-fail) */
    matching: number
    /** Tests where results differed */
    differing: number
  }
  /** Conformance score as a percentage (0-100) */
  conformanceScore: number
  /** Detailed test results */
  tests: {
    /** Tests that pass on both targets */
    bothPass: string[]
    /** Tests that fail on both targets */
    bothFail: string[]
    /** Tests that pass on OpenFlare only */
    openflareOnly: string[]
    /** Tests that pass on comparison target only */
    cloudflareOnly: string[]
  }
  /** Individual test details */
  details: ConformanceTestResult[]
}

/**
 * Options for generating reports
 */
export interface ReporterOptions {
  /** Include detailed test results in the report */
  includeDetails?: boolean
  /** Include individual test timings */
  includeTimings?: boolean
  /** Minimum passing threshold for conformance (0-100) */
  threshold?: number
}

/**
 * ConformanceReporter generates comparison reports between test results
 * from different runtime targets.
 *
 * @example
 * ```ts
 * const reporter = new ConformanceReporter()
 *
 * // Generate report from test results
 * const report = reporter.generateReport(testResults, 'openflare', 'cloudflare')
 *
 * // Output in different formats
 * console.log(reporter.formatConsoleTable(report))
 * console.log(reporter.formatMarkdown(report))
 * fs.writeFileSync('report.json', reporter.formatJSON(report))
 * ```
 */
export class ConformanceReporter {
  private options: ReporterOptions

  /**
   * Creates a new ConformanceReporter instance
   *
   * @param options - Reporter configuration options
   */
  constructor(options: ReporterOptions = {}) {
    this.options = {
      includeDetails: options.includeDetails ?? true,
      includeTimings: options.includeTimings ?? false,
      threshold: options.threshold ?? 95,
    }
  }

  /**
   * Generates a conformance report from test results
   *
   * @param results - Array of ConformanceTestResult objects
   * @param primaryTarget - Name of the primary target (e.g., 'openflare')
   * @param comparisonTarget - Name of the comparison target (e.g., 'cloudflare')
   * @returns ConformanceReport with summary and detailed results
   */
  generateReport(
    results: ConformanceTestResult[],
    primaryTarget: TestTarget | string,
    comparisonTarget: TestTarget | string
  ): ConformanceReport {
    const bothPass: string[] = []
    const bothFail: string[] = []
    const openflareOnly: string[] = []
    const cloudflareOnly: string[] = []

    for (const result of results) {
      const primaryPasses = result.openflare.status === 'pass'
      const comparisonPasses = result.comparison.status === 'pass'

      if (primaryPasses && comparisonPasses) {
        bothPass.push(result.name)
      } else if (!primaryPasses && !comparisonPasses) {
        bothFail.push(result.name)
      } else if (primaryPasses && !comparisonPasses) {
        openflareOnly.push(result.name)
      } else {
        cloudflareOnly.push(result.name)
      }
    }

    const total = results.length
    const matching = bothPass.length + bothFail.length
    const differing = openflareOnly.length + cloudflareOnly.length

    // Conformance score: percentage of tests where behavior matches
    const conformanceScore = total > 0 ? (matching / total) * 100 : 100

    return {
      timestamp: new Date().toISOString(),
      primaryTarget,
      comparisonTarget,
      summary: {
        total,
        bothPass: bothPass.length,
        bothFail: bothFail.length,
        openflareOnly: openflareOnly.length,
        cloudflareOnly: cloudflareOnly.length,
        matching,
        differing,
      },
      conformanceScore,
      tests: {
        bothPass,
        bothFail,
        openflareOnly,
        cloudflareOnly,
      },
      details: this.options.includeDetails ? results : [],
    }
  }

  /**
   * Generates a conformance report from MultiTargetRunner results
   *
   * @param primaryResults - Results from the primary target
   * @param comparisonResults - Results from the comparison target
   * @returns ConformanceReport with summary and detailed results
   */
  generateReportFromTargetResults(
    primaryResults: TargetResult,
    comparisonResults: TargetResult
  ): ConformanceReport {
    const primaryTarget = primaryResults.target
    const comparisonTarget = comparisonResults.target

    // Build maps for comparison
    const primaryMap = new Map<string, TestFileResult>()
    const comparisonMap = new Map<string, TestFileResult>()

    for (const result of primaryResults.results) {
      primaryMap.set(result.path, result)
    }

    for (const result of comparisonResults.results) {
      comparisonMap.set(result.path, result)
    }

    // Build comparison results
    const results: ConformanceTestResult[] = []
    const allPaths = new Set([...primaryMap.keys(), ...comparisonMap.keys()])

    for (const path of allPaths) {
      const primaryResult = primaryMap.get(path)
      const comparisonResult = comparisonMap.get(path)

      // For each test case
      if (primaryResult && comparisonResult) {
        // Compare at test case level
        const primaryCases = new Map<string, TestCaseResult>()
        const comparisonCases = new Map<string, TestCaseResult>()

        for (const tc of primaryResult.cases) {
          primaryCases.set(tc.name, tc)
        }

        for (const tc of comparisonResult.cases) {
          comparisonCases.set(tc.name, tc)
        }

        const allCaseNames = new Set([...primaryCases.keys(), ...comparisonCases.keys()])

        for (const caseName of allCaseNames) {
          const primaryCase = primaryCases.get(caseName)
          const comparisonCase = comparisonCases.get(caseName)

          const primaryStatus = primaryCase?.status ?? 'skip'
          const comparisonStatus = comparisonCase?.status ?? 'skip'

          const normalizedPrimary = primaryStatus === 'timeout' ? 'fail' : primaryStatus
          const normalizedComparison = comparisonStatus === 'timeout' ? 'fail' : comparisonStatus

          results.push({
            name: `${path}::${caseName}`,
            openflare: {
              status: normalizedPrimary as 'pass' | 'fail' | 'error' | 'skip',
              message: primaryCase?.message,
            },
            comparison: {
              status: normalizedComparison as 'pass' | 'fail' | 'error' | 'skip',
              message: comparisonCase?.message,
            },
            matches: normalizedPrimary === normalizedComparison,
          })
        }
      } else if (primaryResult) {
        // Only in primary
        for (const tc of primaryResult.cases) {
          results.push({
            name: `${path}::${tc.name}`,
            openflare: {
              status: tc.status === 'timeout' ? 'fail' : tc.status,
              message: tc.message,
            },
            comparison: { status: 'skip', message: 'Test not run on comparison target' },
            matches: false,
          })
        }
      } else if (comparisonResult) {
        // Only in comparison
        for (const tc of comparisonResult.cases) {
          results.push({
            name: `${path}::${tc.name}`,
            openflare: { status: 'skip', message: 'Test not run on primary target' },
            comparison: {
              status: tc.status === 'timeout' ? 'fail' : tc.status,
              message: tc.message,
            },
            matches: false,
          })
        }
      }
    }

    return this.generateReport(results, primaryTarget, comparisonTarget)
  }

  /**
   * Compares results from a MultiTargetRunner comparison
   *
   * @param comparison - TargetComparison from MultiTargetRunner.compare()
   * @returns ConformanceReport with summary and detailed results
   */
  generateReportFromComparison(comparison: TargetComparison): ConformanceReport {
    const results: ConformanceTestResult[] = []

    // Both pass
    for (const path of comparison.bothPass) {
      results.push({
        name: path,
        openflare: { status: 'pass' },
        comparison: { status: 'pass' },
        matches: true,
      })
    }

    // Both fail
    for (const path of comparison.bothFail) {
      results.push({
        name: path,
        openflare: { status: 'fail' },
        comparison: { status: 'fail' },
        matches: true,
      })
    }

    // Only target1 passes
    for (const path of comparison.onlyTarget1Passes) {
      results.push({
        name: path,
        openflare: { status: 'pass' },
        comparison: { status: 'fail' },
        matches: false,
      })
    }

    // Only target2 passes
    for (const path of comparison.onlyTarget2Passes) {
      results.push({
        name: path,
        openflare: { status: 'fail' },
        comparison: { status: 'pass' },
        matches: false,
      })
    }

    return this.generateReport(results, comparison.target1, comparison.target2)
  }

  /**
   * Formats a ConformanceReport as a console-friendly table
   *
   * @param report - The conformance report to format
   * @returns Formatted string for console output
   */
  formatConsoleTable(report: ConformanceReport): string {
    const lines: string[] = []

    lines.push('='.repeat(60))
    lines.push('CONFORMANCE REPORT')
    lines.push('='.repeat(60))
    lines.push(`Generated: ${report.timestamp}`)
    lines.push(`Primary Target: ${report.primaryTarget}`)
    lines.push(`Comparison Target: ${report.comparisonTarget}`)
    lines.push('')

    // Summary table
    lines.push('-'.repeat(60))
    lines.push('SUMMARY')
    lines.push('-'.repeat(60))
    lines.push(`Total Tests:         ${report.summary.total}`)
    lines.push(`Both Pass:           ${report.summary.bothPass}`)
    lines.push(`Both Fail:           ${report.summary.bothFail}`)
    lines.push(`${report.primaryTarget} Only:      ${report.summary.openflareOnly}`)
    lines.push(`${report.comparisonTarget} Only: ${report.summary.cloudflareOnly}`)
    lines.push('')
    lines.push(`Matching:            ${report.summary.matching}`)
    lines.push(`Differing:           ${report.summary.differing}`)
    lines.push('')
    lines.push(`CONFORMANCE SCORE:   ${report.conformanceScore.toFixed(1)}%`)

    // Check threshold
    const threshold = this.options.threshold ?? 95
    if (report.conformanceScore >= threshold) {
      lines.push(`Status:              PASS (>= ${threshold}%)`)
    } else {
      lines.push(`Status:              FAIL (< ${threshold}%)`)
    }

    lines.push('')

    // Differences section
    if (report.tests.openflareOnly.length > 0 || report.tests.cloudflareOnly.length > 0) {
      lines.push('-'.repeat(60))
      lines.push('DIFFERENCES')
      lines.push('-'.repeat(60))

      if (report.tests.openflareOnly.length > 0) {
        lines.push('')
        lines.push(`Passes on ${report.primaryTarget} only (${report.tests.openflareOnly.length}):`)
        for (const test of report.tests.openflareOnly.slice(0, 10)) {
          lines.push(`  - ${test}`)
        }
        if (report.tests.openflareOnly.length > 10) {
          lines.push(`  ... and ${report.tests.openflareOnly.length - 10} more`)
        }
      }

      if (report.tests.cloudflareOnly.length > 0) {
        lines.push('')
        lines.push(`Passes on ${report.comparisonTarget} only (${report.tests.cloudflareOnly.length}):`)
        for (const test of report.tests.cloudflareOnly.slice(0, 10)) {
          lines.push(`  - ${test}`)
        }
        if (report.tests.cloudflareOnly.length > 10) {
          lines.push(`  ... and ${report.tests.cloudflareOnly.length - 10} more`)
        }
      }
    }

    lines.push('')
    lines.push('='.repeat(60))

    return lines.join('\n')
  }

  /**
   * Formats a ConformanceReport as Markdown
   *
   * @param report - The conformance report to format
   * @returns Markdown-formatted string
   */
  formatMarkdown(report: ConformanceReport): string {
    const lines: string[] = []

    lines.push('# Conformance Report')
    lines.push('')
    lines.push(`**Generated:** ${report.timestamp}`)
    lines.push('')
    lines.push(`**Primary Target:** ${report.primaryTarget}`)
    lines.push('')
    lines.push(`**Comparison Target:** ${report.comparisonTarget}`)
    lines.push('')

    // Summary
    lines.push('## Summary')
    lines.push('')
    lines.push('| Metric | Count |')
    lines.push('|--------|-------|')
    lines.push(`| Total Tests | ${report.summary.total} |`)
    lines.push(`| Both Pass | ${report.summary.bothPass} |`)
    lines.push(`| Both Fail | ${report.summary.bothFail} |`)
    lines.push(`| ${report.primaryTarget} Only | ${report.summary.openflareOnly} |`)
    lines.push(`| ${report.comparisonTarget} Only | ${report.summary.cloudflareOnly} |`)
    lines.push('')

    // Conformance score
    const threshold = this.options.threshold ?? 95
    const status = report.conformanceScore >= threshold ? 'PASS' : 'FAIL'
    const statusEmoji = report.conformanceScore >= threshold ? '' : ''

    lines.push('## Conformance Score')
    lines.push('')
    lines.push(`**Score:** ${report.conformanceScore.toFixed(1)}%`)
    lines.push('')
    lines.push(`**Status:** ${status} (threshold: ${threshold}%)`)
    lines.push('')

    // Differences
    if (report.tests.openflareOnly.length > 0 || report.tests.cloudflareOnly.length > 0) {
      lines.push('## Differences')
      lines.push('')

      if (report.tests.openflareOnly.length > 0) {
        lines.push(`### Passes on ${report.primaryTarget} Only`)
        lines.push('')
        for (const test of report.tests.openflareOnly) {
          lines.push(`- \`${test}\``)
        }
        lines.push('')
      }

      if (report.tests.cloudflareOnly.length > 0) {
        lines.push(`### Passes on ${report.comparisonTarget} Only`)
        lines.push('')
        for (const test of report.tests.cloudflareOnly) {
          lines.push(`- \`${test}\``)
        }
        lines.push('')
      }
    }

    // Both pass section (collapsed)
    if (report.tests.bothPass.length > 0) {
      lines.push('<details>')
      lines.push(`<summary>Both Pass (${report.tests.bothPass.length} tests)</summary>`)
      lines.push('')
      for (const test of report.tests.bothPass) {
        lines.push(`- \`${test}\``)
      }
      lines.push('')
      lines.push('</details>')
      lines.push('')
    }

    // Both fail section (collapsed)
    if (report.tests.bothFail.length > 0) {
      lines.push('<details>')
      lines.push(`<summary>Both Fail (${report.tests.bothFail.length} tests)</summary>`)
      lines.push('')
      for (const test of report.tests.bothFail) {
        lines.push(`- \`${test}\``)
      }
      lines.push('')
      lines.push('</details>')
      lines.push('')
    }

    return lines.join('\n')
  }

  /**
   * Formats a ConformanceReport as JSON
   *
   * @param report - The conformance report to format
   * @param pretty - Whether to pretty-print the JSON (default: true)
   * @returns JSON string
   */
  formatJSON(report: ConformanceReport, pretty: boolean = true): string {
    return pretty ? JSON.stringify(report, null, 2) : JSON.stringify(report)
  }

  /**
   * Checks if a report passes the conformance threshold
   *
   * @param report - The conformance report to check
   * @param threshold - Override threshold (uses reporter default if not specified)
   * @returns true if the conformance score meets or exceeds the threshold
   */
  passesThreshold(report: ConformanceReport, threshold?: number): boolean {
    const effectiveThreshold = threshold ?? this.options.threshold ?? 95
    return report.conformanceScore >= effectiveThreshold
  }

  /**
   * Generates a summary line for CI output
   *
   * @param report - The conformance report
   * @returns Single-line summary string
   */
  formatCISummary(report: ConformanceReport): string {
    const threshold = this.options.threshold ?? 95
    const status = report.conformanceScore >= threshold ? 'PASS' : 'FAIL'
    return `Conformance: ${report.conformanceScore.toFixed(1)}% (${status}) - ` +
      `${report.summary.bothPass} pass, ${report.summary.bothFail} fail, ` +
      `${report.summary.differing} differ (${report.primaryTarget} vs ${report.comparisonTarget})`
  }
}

/**
 * Compares test results from two targets and generates a conformance report.
 *
 * Utility function for quick comparisons without instantiating a reporter.
 *
 * @param openflareResults - Results from OpenFlare
 * @param cloudflareResults - Results from Cloudflare/Miniflare
 * @returns ConformanceReport with comparison results
 *
 * @example
 * ```ts
 * const report = compareResults(openflareResults, cloudflareResults)
 * console.log(`Conformance: ${report.conformanceScore}%`)
 * ```
 */
export function compareResults(
  openflareResults: TestFileResult[],
  cloudflareResults: TestFileResult[]
): ConformanceReport {
  const reporter = new ConformanceReporter()

  // Build maps
  const openflareMap = new Map<string, TestFileResult>()
  const cloudflareMap = new Map<string, TestFileResult>()

  for (const result of openflareResults) {
    openflareMap.set(result.path, result)
  }

  for (const result of cloudflareResults) {
    cloudflareMap.set(result.path, result)
  }

  // Compare
  const results: ConformanceTestResult[] = []
  const allPaths = new Set([...openflareMap.keys(), ...cloudflareMap.keys()])

  for (const path of allPaths) {
    const openflare = openflareMap.get(path)
    const cloudflare = cloudflareMap.get(path)

    const openflareStatus = openflare?.status === 'pass' ? 'pass' : 'fail'
    const cloudflareStatus = cloudflare?.status === 'pass' ? 'pass' : 'fail'

    results.push({
      name: path,
      openflare: {
        status: openflareStatus,
        message: openflare?.harnessError,
      },
      comparison: {
        status: cloudflareStatus,
        message: cloudflare?.harnessError,
      },
      matches: openflareStatus === cloudflareStatus,
    })
  }

  return reporter.generateReport(results, 'openflare', 'cloudflare')
}

/**
 * Loads and parses a conformance report from JSON
 *
 * @param json - JSON string containing a conformance report
 * @returns Parsed ConformanceReport
 */
export function parseConformanceReport(json: string): ConformanceReport {
  return JSON.parse(json) as ConformanceReport
}
