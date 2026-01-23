/**
 * Load Testing Framework for OpenFlare
 *
 * Provides comprehensive load testing capabilities including:
 * - Concurrent request execution
 * - Latency percentile calculation (p50, p95, p99)
 * - Throughput reporting
 * - Connection pooling
 * - Rate limiting
 * - Progress callbacks
 * - Request hooks
 */

import { Agent } from 'http';
import { Agent as HttpsAgent } from 'https';

/**
 * Connection pooling configuration
 */
export interface ConnectionPooling {
  enabled: boolean;
  maxConnections: number;
  keepAlive: boolean;
  keepAliveMsecs?: number;
}

/**
 * Connection statistics
 */
export interface ConnectionStats {
  created: number;
  closed: number;
  reused: number;
  maxActive: number;
}

/**
 * Progress information during test execution
 */
export interface ProgressInfo {
  completedRequests: number;
  elapsedTime: number;
  currentThroughput: number;
}

/**
 * Error information grouped by type
 */
export interface ErrorInfo {
  type: string;
  count: number;
  message: string;
}

/**
 * Load test configuration
 */
export interface LoadTestConfig {
  target: string;
  concurrency?: number;
  duration?: number; // ms
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: string;
  headers?: Record<string, string>;
  connectionPooling?: ConnectionPooling;
  warmupDuration?: number; // ms
  rateLimit?: number; // req/sec
  maxRequests?: number;
  requestTimeout?: number; // ms
  onProgress?: (progress: ProgressInfo) => void;
  beforeRequest?: () => void;
  afterRequest?: (response: RequestResult) => void;
  validateResponse?: (response: RequestResult) => boolean;
}

/**
 * Individual request result
 */
interface RequestResult {
  success: boolean;
  latency: number;
  status?: number;
  error?: Error;
}

/**
 * Latency metrics
 */
export interface LatencyMetrics {
  p50: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  mean: number;
  samples: number[];
}

/**
 * Throughput metrics
 */
export interface ThroughputMetrics {
  requestsPerSecond: number;
}

/**
 * Load test result
 */
export interface LoadTestResult {
  config: LoadTestConfig;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  duration: number;
  concurrency: number;
  throughput: ThroughputMetrics;
  latency: LatencyMetrics;
  successRate: number;
  timestamp: number;
  connectionStats?: ConnectionStats;
  warmupDuration?: number;
  stopped?: boolean;
  errors?: ErrorInfo[];
  validationFailures?: number;
  format: (type?: 'text' | 'json' | 'markdown') => string;
}

/**
 * Load tester class
 */
export class LoadTester {
  private config: LoadTestConfig;
  private stopped = false;
  private agent?: Agent | HttpsAgent;

  constructor(config?: Partial<LoadTestConfig>) {
    this.config = {
      target: 'http://localhost',
      concurrency: 1,
      duration: 1000,
      method: 'GET',
      ...config,
    };

    // Initialize connection pool if enabled
    if (this.config.connectionPooling?.enabled) {
      const isHttps = this.config.target.startsWith('https://');
      const AgentClass = isHttps ? HttpsAgent : Agent;
      this.agent = new AgentClass({
        keepAlive: this.config.connectionPooling.keepAlive,
        keepAliveMsecs: this.config.connectionPooling.keepAliveMsecs || 1000,
        maxSockets: this.config.connectionPooling.maxConnections || Infinity,
        maxFreeSockets: this.config.connectionPooling.maxConnections || 256,
      });
    }
  }

  /**
   * Run the load test
   */
  async run(overrideConfig?: Partial<LoadTestConfig>): Promise<LoadTestResult> {
    // Merge configuration
    const config = { ...this.config, ...overrideConfig };
    this.stopped = false;

    const startTime = Date.now();
    const latencies: number[] = [];
    const errors: Map<string, { count: number; message: string }> = new Map();
    const connectionStats: ConnectionStats = {
      created: 0,
      closed: 0,
      reused: 0,
      maxActive: 0,
    };

    let totalRequests = 0;
    let successfulRequests = 0;
    let failedRequests = 0;
    let validationFailures = 0;
    let activeConnections = 0;
    let warmupEndTime = startTime;

    // Warmup phase
    if (config.warmupDuration && config.warmupDuration > 0) {
      warmupEndTime = startTime + config.warmupDuration;
    }

    // Rate limiting setup - shared across all workers
    const rateLimiter = {
      lastRequestTime: startTime,
      requestCount: 0,
    };
    const minRequestInterval = config.rateLimit ? (1000 * (config.concurrency || 1)) / config.rateLimit : 0;

    // Semaphore for max connections
    let activeSlots = 0;
    const maxConnections = config.connectionPooling?.enabled
      ? config.connectionPooling.maxConnections
      : (config.concurrency || 1);

    // Track first request per connection for creation tracking
    const connectionUsage = new Map<number, number>();

    // Create worker function
    const worker = async (workerId: number): Promise<void> => {
      let requestsForThisWorker = 0;

      while (!this.stopped) {
        const now = Date.now();
        const elapsed = now - startTime;

        // Check if we've exceeded duration (including warmup)
        const totalDuration = (config.duration || 0) + (config.warmupDuration || 0);
        if (config.duration && elapsed >= totalDuration) {
          break;
        }

        // Check if we've reached max requests (global limit) - check before incrementing
        if (config.maxRequests && totalRequests >= config.maxRequests) {
          break;
        }

        // Pre-increment to claim this request slot atomically
        const myRequestNumber = totalRequests++;
        if (config.maxRequests && myRequestNumber >= config.maxRequests) {
          totalRequests--; // Release the slot we claimed
          break;
        }

        // Wait if we've hit the connection limit
        while (activeSlots >= maxConnections) {
          await sleep(1);
        }

        // Rate limiting (shared across all workers)
        if (minRequestInterval > 0) {
          const timeSinceLastRequest = now - rateLimiter.lastRequestTime;
          if (timeSinceLastRequest < minRequestInterval) {
            await sleep(minRequestInterval - timeSinceLastRequest);
          }
          rateLimiter.lastRequestTime = Date.now();
        }

        // Acquire connection slot
        activeSlots++;
        activeConnections++;
        connectionStats.maxActive = Math.max(connectionStats.maxActive, activeConnections);

        // Execute request
        try {
          config.beforeRequest?.();

          const requestStart = performance.now();
          const result = await this.executeRequest(config);
          const requestEnd = performance.now();
          const latency = requestEnd - requestStart;

          config.afterRequest?.(result);

          // Track connection reuse vs creation
          const prevRequests = connectionUsage.get(workerId) || 0;
          connectionUsage.set(workerId, prevRequests + 1);

          if (config.connectionPooling?.enabled && config.connectionPooling.keepAlive) {
            if (prevRequests === 0) {
              connectionStats.created++;
            } else {
              connectionStats.reused++;
            }
          } else {
            connectionStats.created++;
          }

          requestsForThisWorker++;

          // Only record metrics after warmup
          const isWarmup = Date.now() < warmupEndTime;
          if (!isWarmup) {
            latencies.push(latency);

            if (result.success) {
              // Validate response if validator provided
              if (config.validateResponse) {
                const isValid = config.validateResponse(result);
                if (isValid) {
                  successfulRequests++;
                } else {
                  failedRequests++;
                  validationFailures++;
                }
              } else {
                successfulRequests++;
              }
            } else {
              failedRequests++;
              if (result.error) {
                const errorType = result.error.name || 'UnknownError';
                const existing = errors.get(errorType) || { count: 0, message: result.error.message };
                existing.count++;
                errors.set(errorType, existing);
              }
            }
          }

          // Progress callback
          if (config.onProgress && totalRequests % 10 === 0) {
            const elapsedTime = Date.now() - startTime;
            const currentThroughput = (totalRequests / elapsedTime) * 1000;
            config.onProgress({
              completedRequests: totalRequests,
              elapsedTime,
              currentThroughput,
            });
          }
        } catch (error) {
          const isWarmup = Date.now() < warmupEndTime;
          if (!isWarmup) {
            failedRequests++;
          }

          const errorType = error instanceof Error ? error.name : 'UnknownError';
          const errorMessage = error instanceof Error ? error.message : String(error);
          const existing = errors.get(errorType) || { count: 0, message: errorMessage };
          existing.count++;
          errors.set(errorType, existing);
        } finally {
          // Release connection slot
          activeSlots--;
          activeConnections--;
        }
      }
    };

    // Launch concurrent workers
    const workers: Promise<void>[] = [];
    const concurrency = config.concurrency || 1;
    for (let i = 0; i < concurrency; i++) {
      workers.push(worker(i));
    }

    // Wait for all workers to complete
    await Promise.all(workers);

    const endTime = Date.now();
    const actualDuration = endTime - warmupEndTime;

    // Calculate metrics
    const latencyMetrics = this.calculateLatencyMetrics(latencies);
    const requestsPerSecond = (successfulRequests + failedRequests) / (actualDuration / 1000);
    const successRate = totalRequests > 0 ? (successfulRequests / (successfulRequests + failedRequests)) * 100 : 0;

    // Format errors
    const errorInfos: ErrorInfo[] = Array.from(errors.entries()).map(([type, info]) => ({
      type,
      count: info.count,
      message: info.message,
    }));

    const baseResult: LoadTestResult = {
      config,
      totalRequests,
      successfulRequests,
      failedRequests,
      duration: actualDuration,
      concurrency,
      throughput: {
        requestsPerSecond,
      },
      latency: latencyMetrics,
      successRate,
      timestamp: startTime,
      format: (type = 'text') => this.formatResult(baseResult, type),
    };

    // Add optional properties only if they have values
    if (config.connectionPooling?.enabled) {
      baseResult.connectionStats = connectionStats;
    }
    if (config.warmupDuration !== undefined) {
      baseResult.warmupDuration = config.warmupDuration;
    }
    if (this.stopped) {
      baseResult.stopped = this.stopped;
    }
    if (errorInfos.length > 0) {
      baseResult.errors = errorInfos;
    }
    // Always set validationFailures if validator was provided
    if (config.validateResponse !== undefined) {
      baseResult.validationFailures = validationFailures;
    }

    const result = baseResult;

    // Cleanup agent
    if (this.agent) {
      this.agent.destroy();
    }

    return result;
  }

  /**
   * Stop the load test
   */
  stop(): void {
    this.stopped = true;
  }

  /**
   * Execute a single request
   */
  private async executeRequest(config: LoadTestConfig): Promise<RequestResult> {
    const startTime = performance.now();

    try {
      const controller = new AbortController();
      const timeoutId = config.requestTimeout
        ? setTimeout(() => controller.abort(), config.requestTimeout)
        : undefined;

      const response = await fetch(config.target, {
        method: config.method || 'GET',
        headers: config.headers,
        body: config.body,
        signal: controller.signal,
        // @ts-ignore - agent not in standard fetch types but supported in Node
        agent: this.agent,
      });

      if (timeoutId) clearTimeout(timeoutId);

      const endTime = performance.now();

      return {
        success: response.ok,
        latency: endTime - startTime,
        status: response.status,
      };
    } catch (error) {
      const endTime = performance.now();
      return {
        success: false,
        latency: endTime - startTime,
        error: error instanceof Error ? error : new Error(String(error)),
      };
    }
  }

  /**
   * Calculate latency percentiles
   */
  private calculateLatencyMetrics(latencies: number[]): LatencyMetrics {
    if (latencies.length === 0) {
      return {
        p50: 0,
        p95: 0,
        p99: 0,
        min: 0,
        max: 0,
        mean: 0,
        samples: [],
      };
    }

    const sorted = [...latencies].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, val) => acc + val, 0);

    return {
      p50: this.percentile(sorted, 50),
      p95: this.percentile(sorted, 95),
      p99: this.percentile(sorted, 99),
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean: sum / sorted.length,
      samples: sorted,
    };
  }

  /**
   * Calculate a percentile from sorted array
   */
  private percentile(sorted: number[], p: number): number {
    const index = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.max(0, index)];
  }

  /**
   * Format result for output
   */
  private formatResult(result: LoadTestResult, type: 'text' | 'json' | 'markdown'): string {
    if (type === 'json') {
      return JSON.stringify(result, null, 2);
    }

    if (type === 'markdown') {
      return this.formatMarkdown(result);
    }

    return this.formatText(result);
  }

  /**
   * Format as text
   */
  private formatText(result: LoadTestResult): string {
    const lines: string[] = [];
    lines.push('Load Test Results');
    lines.push('=================');
    lines.push('');
    lines.push(`Target: ${result.config.target}`);
    lines.push(`Concurrency: ${result.concurrency}`);
    lines.push(`Duration: ${result.duration}ms`);
    lines.push('');
    lines.push('Requests:');
    lines.push(`  Total: ${result.totalRequests}`);
    lines.push(`  Successful: ${result.successfulRequests}`);
    lines.push(`  Failed: ${result.failedRequests}`);
    lines.push(`  Success Rate: ${result.successRate.toFixed(2)}%`);
    lines.push('');
    lines.push('Throughput:');
    lines.push(`  Requests/sec: ${result.throughput.requestsPerSecond.toFixed(2)}`);
    lines.push('');
    lines.push('Latency:');
    lines.push(`  Min: ${result.latency.min.toFixed(2)}ms`);
    lines.push(`  Mean: ${result.latency.mean.toFixed(2)}ms`);
    lines.push(`  p50: ${result.latency.p50.toFixed(2)}ms`);
    lines.push(`  p95: ${result.latency.p95.toFixed(2)}ms`);
    lines.push(`  p99: ${result.latency.p99.toFixed(2)}ms`);
    lines.push(`  Max: ${result.latency.max.toFixed(2)}ms`);

    if (result.connectionStats) {
      lines.push('');
      lines.push('Connection Stats:');
      lines.push(`  Created: ${result.connectionStats.created}`);
      lines.push(`  Reused: ${result.connectionStats.reused}`);
      lines.push(`  Max Active: ${result.connectionStats.maxActive}`);
    }

    if (result.errors && result.errors.length > 0) {
      lines.push('');
      lines.push('Errors:');
      for (const error of result.errors) {
        lines.push(`  ${error.type}: ${error.count} (${error.message})`);
      }
    }

    return lines.join('\n');
  }

  /**
   * Format as markdown
   */
  private formatMarkdown(result: LoadTestResult): string {
    const lines: string[] = [];
    lines.push('## Load Test Results');
    lines.push('');
    lines.push('### Configuration');
    lines.push(`- **Target**: ${result.config.target}`);
    lines.push(`- **Concurrency**: ${result.concurrency}`);
    lines.push(`- **Duration**: ${result.duration}ms`);
    lines.push('');
    lines.push('### Requests');
    lines.push(`- **Total**: ${result.totalRequests}`);
    lines.push(`- **Successful**: ${result.successfulRequests}`);
    lines.push(`- **Failed**: ${result.failedRequests}`);
    lines.push(`- **Success Rate**: ${result.successRate.toFixed(2)}%`);
    lines.push('');
    lines.push('### Throughput');
    lines.push(`- **Requests/sec**: ${result.throughput.requestsPerSecond.toFixed(2)}`);
    lines.push('');
    lines.push('### Latency');
    lines.push(`- **Min**: ${result.latency.min.toFixed(2)}ms`);
    lines.push(`- **Mean**: ${result.latency.mean.toFixed(2)}ms`);
    lines.push(`- **p50**: ${result.latency.p50.toFixed(2)}ms`);
    lines.push(`- **p95**: ${result.latency.p95.toFixed(2)}ms`);
    lines.push(`- **p99**: ${result.latency.p99.toFixed(2)}ms`);
    lines.push(`- **Max**: ${result.latency.max.toFixed(2)}ms`);

    if (result.connectionStats) {
      lines.push('');
      lines.push('### Connection Stats');
      lines.push(`- **Created**: ${result.connectionStats.created}`);
      lines.push(`- **Reused**: ${result.connectionStats.reused}`);
      lines.push(`- **Max Active**: ${result.connectionStats.maxActive}`);
    }

    if (result.errors && result.errors.length > 0) {
      lines.push('');
      lines.push('### Errors');
      for (const error of result.errors) {
        lines.push(`- **${error.type}**: ${error.count} (${error.message})`);
      }
    }

    return lines.join('\n');
  }
}

/**
 * Sleep helper
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
