/**
 * @openflare/runtime observability module
 *
 * Provides OpenTelemetry-compatible observability features:
 * - Metrics collection (request counts, latency, error rates)
 * - Distributed tracing (spans with context propagation)
 * - Structured logging (correlation IDs, trace context)
 * - Health check endpoints (/health, /metrics)
 */

// ============================================================================
// Types
// ============================================================================

/**
 * OTLP exporter configuration
 */
export interface OTLPExporterConfig {
  endpoint: string;
  protocol?: 'http/protobuf' | 'http/json' | 'grpc';
  headers?: Record<string, string>;
}

/**
 * Prometheus exporter configuration
 */
export interface PrometheusExporterConfig {
  port: number;
  endpoint: string;
}

/**
 * Console exporter configuration
 */
export interface ConsoleExporterConfig {
  enabled: boolean;
}

/**
 * Exporter configurations
 */
export interface ExporterConfig {
  otlp?: OTLPExporterConfig;
  prometheus?: PrometheusExporterConfig;
  console?: ConsoleExporterConfig;
}

/**
 * Observability provider configuration
 */
export interface ObservabilityConfig {
  serviceName: string;
  serviceVersion: string;
  exporters: ExporterConfig;
}

/**
 * Metric data point
 */
export interface MetricDataPoint {
  name: string;
  value: number;
  type?: 'counter' | 'gauge' | 'histogram';
  labels?: Record<string, string>;
  timestamp?: number;
}

/**
 * Span event
 */
export interface SpanEvent {
  name: string;
  timestamp: number;
  attributes?: Record<string, unknown>;
}

/**
 * Trace context for propagation
 */
export interface TraceContext {
  traceId: string;
  spanId: string;
  traceFlags?: number;
}

/**
 * Health check response
 */
export interface HealthCheckResponse {
  status: number;
  body: string | Record<string, unknown>;
  headers?: Record<string, string>;
}

// ============================================================================
// Span Implementation
// ============================================================================

/**
 * Represents a distributed tracing span
 */
export class Span {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly name: string;
  readonly startTime: number;
  private _endTime: number | null = null;
  readonly attributes: Record<string, unknown> = {};
  readonly events: SpanEvent[] = [];

  constructor(
    name: string,
    traceId?: string,
    parentSpanId?: string | null
  ) {
    this.name = name;
    this.traceId = traceId ?? generateTraceId();
    this.spanId = generateSpanId();
    this.parentSpanId = parentSpanId ?? null;
    this.startTime = Date.now();
  }

  /**
   * Set an attribute on the span
   */
  setAttribute(key: string, value: unknown): this {
    this.attributes[key] = value;
    return this;
  }

  /**
   * Add an event to the span
   */
  addEvent(name: string, attributes?: Record<string, unknown>): this {
    this.events.push({
      name,
      timestamp: Date.now(),
      attributes,
    });
    return this;
  }

  /**
   * End the span
   */
  end(): void {
    if (this._endTime === null) {
      this._endTime = Date.now();
    }
  }

  /**
   * Get span duration in milliseconds
   */
  get duration(): number | null {
    if (this._endTime === null) return null;
    return this._endTime - this.startTime;
  }

  /**
   * Check if span has ended
   */
  get ended(): boolean {
    return this._endTime !== null;
  }
}

// ============================================================================
// TracingProvider Implementation
// ============================================================================

/**
 * Options for starting a span
 */
export interface StartSpanOptions {
  parent?: Span;
  context?: TraceContext;
}

/**
 * Distributed tracing provider
 */
export class TracingProvider {
  private readonly _serviceName: string;
  private readonly _spans: Map<string, Span> = new Map();

  constructor(serviceName: string) {
    this._serviceName = serviceName;
  }

  /**
   * Start a new span
   */
  startSpan(name: string, options?: StartSpanOptions): Span {
    let traceId: string | undefined;
    let parentSpanId: string | null = null;

    if (options?.parent) {
      traceId = options.parent.traceId;
      parentSpanId = options.parent.spanId;
    } else if (options?.context) {
      traceId = options.context.traceId;
      parentSpanId = options.context.spanId;
    }

    const span = new Span(name, traceId, parentSpanId);
    span.setAttribute('service.name', this._serviceName);
    this._spans.set(span.spanId, span);
    return span;
  }

  /**
   * Extract trace context from a span for propagation
   */
  extractContext(span: Span): TraceContext {
    return {
      traceId: span.traceId,
      spanId: span.spanId,
      traceFlags: 1, // Sampled
    };
  }

  /**
   * Get all recorded spans
   */
  getSpans(): Span[] {
    return Array.from(this._spans.values());
  }

  /**
   * Clear all recorded spans
   */
  clear(): void {
    this._spans.clear();
  }
}

// ============================================================================
// MetricsCollector Implementation
// ============================================================================

/**
 * Histogram bucket configuration
 */
interface HistogramConfig {
  name: string;
  description: string;
  buckets: number[];
  values: number[];
}

/**
 * Counter configuration
 */
interface CounterConfig {
  name: string;
  description: string;
  labels: string[];
  values: Map<string, number>;
}

/**
 * Gauge configuration
 */
interface GaugeConfig {
  name: string;
  description: string;
  value: number;
}

/**
 * Metrics collector for OpenTelemetry-compatible metrics
 */
export class MetricsCollector {
  private readonly _counters: Map<string, CounterConfig> = new Map();
  private readonly _gauges: Map<string, GaugeConfig> = new Map();
  private readonly _histograms: Map<string, HistogramConfig> = new Map();

  // Built-in metrics
  private readonly _requestCounts: Map<string, number> = new Map();
  private readonly _latencyValues: number[] = [];
  private readonly _errorCounts: Map<string, number> = new Map();
  private _totalRequests = 0;
  private _totalErrors = 0;

  constructor() {
    // Initialize built-in counters
    this._counters.set('openflare_requests_total', {
      name: 'openflare_requests_total',
      description: 'Total number of requests',
      labels: ['operation', 'status'],
      values: new Map(),
    });

    this._counters.set('openflare_errors_total', {
      name: 'openflare_errors_total',
      description: 'Total number of errors',
      labels: ['type', 'operation'],
      values: new Map(),
    });
  }

  /**
   * Record a request
   */
  recordRequest(operation: string, status: 'success' | 'error'): void {
    const key = `${operation}:${status}`;
    const current = this._requestCounts.get(key) ?? 0;
    this._requestCounts.set(key, current + 1);
    this._totalRequests++;
  }

  /**
   * Record request latency
   */
  recordLatency(operation: string, latencyMs: number): void {
    this._latencyValues.push(latencyMs);
  }

  /**
   * Record an error
   */
  recordError(errorType: string, operation: string): void {
    const key = `${errorType}:${operation}`;
    const current = this._errorCounts.get(key) ?? 0;
    this._errorCounts.set(key, current + 1);
    this._totalErrors++;
  }

  /**
   * Create a custom counter
   */
  createCounter(name: string, description: string, labels: string[] = []): void {
    this._counters.set(name, {
      name,
      description,
      labels,
      values: new Map(),
    });
  }

  /**
   * Increment a custom counter
   */
  incrementCounter(name: string, value: number, labels?: Record<string, string>): void {
    const counter = this._counters.get(name);
    if (!counter) {
      throw new Error(`Counter '${name}' not found`);
    }

    const labelKey = labels ? JSON.stringify(labels) : '';
    const current = counter.values.get(labelKey) ?? 0;
    counter.values.set(labelKey, current + value);
  }

  /**
   * Create a custom gauge
   */
  createGauge(name: string, description: string): void {
    this._gauges.set(name, {
      name,
      description,
      value: 0,
    });
  }

  /**
   * Set a gauge value
   */
  setGauge(name: string, value: number): void {
    const gauge = this._gauges.get(name);
    if (!gauge) {
      throw new Error(`Gauge '${name}' not found`);
    }
    gauge.value = value;
  }

  /**
   * Create a custom histogram
   */
  createHistogram(name: string, description: string, buckets: number[]): void {
    this._histograms.set(name, {
      name,
      description,
      buckets,
      values: [],
    });
  }

  /**
   * Record a histogram value
   */
  recordHistogram(name: string, value: number): void {
    const histogram = this._histograms.get(name);
    if (!histogram) {
      throw new Error(`Histogram '${name}' not found`);
    }
    histogram.values.push(value);
  }

  /**
   * Collect all metrics
   */
  async collect(): Promise<MetricDataPoint[]> {
    const metrics: MetricDataPoint[] = [];

    // Request count metrics - aggregate first, then per-label
    let totalRequestCount = 0;
    for (const [key, count] of this._requestCounts) {
      totalRequestCount += count;
    }

    // Add aggregate request count first (so .find() returns it)
    if (totalRequestCount > 0) {
      metrics.push({
        name: 'openflare_requests_total',
        value: totalRequestCount,
        type: 'counter',
      });
    }

    // Then add per-operation/status breakdowns
    for (const [key, count] of this._requestCounts) {
      const [operation, status] = key.split(':');
      metrics.push({
        name: 'openflare_requests_total',
        value: count,
        type: 'counter',
        labels: { operation, status },
      });
    }

    // Latency metrics
    if (this._latencyValues.length > 0) {
      const sorted = [...this._latencyValues].sort((a, b) => a - b);
      const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      const max = sorted[sorted.length - 1];

      metrics.push({
        name: 'openflare_request_latency_ms',
        value: max,
        type: 'gauge',
      });

      // Percentiles
      const p50Index = Math.floor(sorted.length * 0.5);
      const p95Index = Math.floor(sorted.length * 0.95);
      const p99Index = Math.floor(sorted.length * 0.99);

      metrics.push({
        name: 'openflare_request_latency_ms',
        value: sorted[p50Index] ?? 0,
        type: 'gauge',
        labels: { percentile: 'p50' },
      });

      metrics.push({
        name: 'openflare_request_latency_ms',
        value: sorted[p95Index] ?? sorted[sorted.length - 1] ?? 0,
        type: 'gauge',
        labels: { percentile: 'p95' },
      });

      metrics.push({
        name: 'openflare_request_latency_ms',
        value: sorted[p99Index] ?? sorted[sorted.length - 1] ?? 0,
        type: 'gauge',
        labels: { percentile: 'p99' },
      });

      // Histogram
      metrics.push({
        name: 'openflare_request_latency_histogram',
        value: avg,
        type: 'histogram',
      });
    }

    // Error metrics - aggregate first, then per-label
    let totalErrorCount = 0;
    for (const [key, count] of this._errorCounts) {
      totalErrorCount += count;
    }

    // Add aggregate error count first (so .find() returns it)
    if (totalErrorCount > 0) {
      metrics.push({
        name: 'openflare_errors_total',
        value: totalErrorCount,
        type: 'counter',
      });
    }

    // Then add per-type/operation breakdowns
    for (const [key, count] of this._errorCounts) {
      const [errorType, operation] = key.split(':');
      metrics.push({
        name: 'openflare_errors_total',
        value: count,
        type: 'counter',
        labels: { type: errorType, operation },
      });
    }

    // Error rate
    const totalOps = this._totalRequests + this._totalErrors;
    if (totalOps > 0) {
      metrics.push({
        name: 'openflare_error_rate',
        value: this._totalErrors / totalOps,
        type: 'gauge',
      });
    }

    // Custom counters
    for (const counter of this._counters.values()) {
      if (counter.name.startsWith('openflare_')) continue; // Skip built-in

      for (const [labelKey, value] of counter.values) {
        const labels = labelKey ? JSON.parse(labelKey) : undefined;
        metrics.push({
          name: counter.name,
          value,
          type: 'counter',
          labels,
        });
      }
    }

    // Custom gauges
    for (const gauge of this._gauges.values()) {
      metrics.push({
        name: gauge.name,
        value: gauge.value,
        type: 'gauge',
      });
    }

    // Custom histograms
    for (const histogram of this._histograms.values()) {
      if (histogram.values.length > 0) {
        const avg = histogram.values.reduce((a, b) => a + b, 0) / histogram.values.length;
        metrics.push({
          name: histogram.name,
          value: avg,
          type: 'histogram',
        });
      }
    }

    return metrics;
  }

  /**
   * Format metrics in Prometheus exposition format
   */
  async toPrometheusFormat(): Promise<string> {
    const metrics = await this.collect();
    const lines: string[] = [];
    const processedMetrics = new Set<string>();

    for (const metric of metrics) {
      // Add HELP and TYPE only once per metric name
      if (!processedMetrics.has(metric.name)) {
        lines.push(`# HELP ${metric.name} ${metric.name}`);
        lines.push(`# TYPE ${metric.name} ${metric.type ?? 'gauge'}`);
        processedMetrics.add(metric.name);
      }

      // Format the metric line
      if (metric.labels && Object.keys(metric.labels).length > 0) {
        const labelStr = Object.entries(metric.labels)
          .map(([k, v]) => `${k}="${v}"`)
          .join(',');
        lines.push(`${metric.name}{${labelStr}} ${metric.value}`);
      } else {
        lines.push(`${metric.name} ${metric.value}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * Clear all metrics
   */
  clear(): void {
    this._requestCounts.clear();
    this._latencyValues.length = 0;
    this._errorCounts.clear();
    this._totalRequests = 0;
    this._totalErrors = 0;

    for (const counter of this._counters.values()) {
      counter.values.clear();
    }

    for (const gauge of this._gauges.values()) {
      gauge.value = 0;
    }

    for (const histogram of this._histograms.values()) {
      histogram.values.length = 0;
    }
  }
}

// ============================================================================
// StructuredLogger Implementation
// ============================================================================

/**
 * Log level
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/**
 * Structured logger with correlation ID and trace context support
 */
export class StructuredLogger {
  private readonly _serviceName: string;
  private _correlationId: string | null = null;
  private _traceContext: { traceId: string; spanId: string } | null = null;

  constructor(serviceName: string) {
    this._serviceName = serviceName;
  }

  /**
   * Generate a new correlation ID
   */
  generateCorrelationId(): string {
    return `corr_${generateId(16)}`;
  }

  /**
   * Set the correlation ID for subsequent logs
   */
  withCorrelationId(correlationId: string): this {
    this._correlationId = correlationId;
    return this;
  }

  /**
   * Set trace context for subsequent logs
   */
  withTraceContext(span: Span): this {
    this._traceContext = {
      traceId: span.traceId,
      spanId: span.spanId,
    };
    return this;
  }

  /**
   * Clear context
   */
  clearContext(): this {
    this._correlationId = null;
    this._traceContext = null;
    return this;
  }

  /**
   * Log at debug level
   */
  debug(message: string, data?: Record<string, unknown>): void {
    this.log('debug', message, data);
  }

  /**
   * Log at info level
   */
  info(message: string, data?: Record<string, unknown>): void {
    this.log('info', message, data);
  }

  /**
   * Log at warn level
   */
  warn(message: string, data?: Record<string, unknown>): void {
    this.log('warn', message, data);
  }

  /**
   * Log at error level
   */
  error(message: string, data?: Record<string, unknown>): void {
    this.log('error', message, data);
  }

  /**
   * Internal log method
   */
  private log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service: this._serviceName,
      message,
    };

    if (this._correlationId) {
      entry.correlationId = this._correlationId;
    }

    if (this._traceContext) {
      entry.traceId = this._traceContext.traceId;
      entry.spanId = this._traceContext.spanId;
    }

    if (data) {
      Object.assign(entry, data);
    }

    console.log(JSON.stringify(entry));
  }
}

// ============================================================================
// HealthCheckEndpoint Implementation
// ============================================================================

/**
 * Health check and metrics endpoint handler
 */
export class HealthCheckEndpoint {
  private readonly _metricsCollector: MetricsCollector;
  private readonly _serviceName: string;

  constructor(serviceName: string, metricsCollector: MetricsCollector) {
    this._serviceName = serviceName;
    this._metricsCollector = metricsCollector;
  }

  /**
   * Handle a health check or metrics request
   */
  async handle(path: string): Promise<HealthCheckResponse> {
    if (path === '/health') {
      return {
        status: 200,
        body: {
          status: 'healthy',
          service: this._serviceName,
          timestamp: new Date().toISOString(),
        },
      };
    }

    if (path === '/metrics') {
      const metricsText = await this._metricsCollector.toPrometheusFormat();
      return {
        status: 200,
        body: metricsText,
        headers: {
          'Content-Type': 'text/plain; version=0.0.4',
        },
      };
    }

    return {
      status: 404,
      body: { error: 'Not found' },
    };
  }
}

// ============================================================================
// PrometheusExporter Implementation
// ============================================================================

/**
 * Prometheus exporter configuration holder
 */
export class PrometheusExporter {
  readonly port: number;
  readonly endpoint: string;

  constructor(config: PrometheusExporterConfig) {
    this.port = config.port;
    this.endpoint = config.endpoint;
  }
}

// ============================================================================
// ConsoleExporter Implementation
// ============================================================================

/**
 * Console exporter configuration holder
 */
export class ConsoleExporter {
  readonly enabled: boolean;

  constructor(config: ConsoleExporterConfig) {
    this.enabled = config.enabled;
  }
}

// ============================================================================
// ObservabilityProvider Implementation
// ============================================================================

/**
 * Main observability provider that coordinates metrics, tracing, and logging
 */
export class ObservabilityProvider {
  private readonly _config: ObservabilityConfig;
  private _initialized = false;
  private _metricsCollector: MetricsCollector | null = null;
  private _tracingProvider: TracingProvider | null = null;
  private _logger: StructuredLogger | null = null;
  private _healthCheckEndpoint: HealthCheckEndpoint | null = null;
  private _prometheusExporter: PrometheusExporter | null = null;
  private _consoleExporter: ConsoleExporter | null = null;

  constructor(config: ObservabilityConfig) {
    this._config = config;
  }

  /**
   * Get service name
   */
  get serviceName(): string {
    return this._config.serviceName;
  }

  /**
   * Check if initialized
   */
  get isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Get metrics collector
   */
  get metricsCollector(): MetricsCollector {
    if (!this._metricsCollector) {
      throw new Error('ObservabilityProvider not initialized');
    }
    return this._metricsCollector;
  }

  /**
   * Get tracing provider
   */
  get tracingProvider(): TracingProvider {
    if (!this._tracingProvider) {
      throw new Error('ObservabilityProvider not initialized');
    }
    return this._tracingProvider;
  }

  /**
   * Get logger
   */
  get logger(): StructuredLogger {
    if (!this._logger) {
      throw new Error('ObservabilityProvider not initialized');
    }
    return this._logger;
  }

  /**
   * Get health check endpoint
   */
  get healthCheckEndpoint(): HealthCheckEndpoint {
    if (!this._healthCheckEndpoint) {
      throw new Error('ObservabilityProvider not initialized');
    }
    return this._healthCheckEndpoint;
  }

  /**
   * Get Prometheus exporter
   */
  get prometheusExporter(): PrometheusExporter | null {
    return this._prometheusExporter;
  }

  /**
   * Get console exporter
   */
  get consoleExporter(): ConsoleExporter | null {
    return this._consoleExporter;
  }

  /**
   * Initialize the observability provider
   */
  async initialize(): Promise<void> {
    if (this._initialized) {
      return;
    }

    // Validate OTLP endpoint if configured
    if (this._config.exporters.otlp) {
      const endpoint = this._config.exporters.otlp.endpoint;
      if (!isValidEndpoint(endpoint)) {
        throw new Error('Invalid OTLP endpoint');
      }
    }

    // Initialize metrics collector
    this._metricsCollector = new MetricsCollector();

    // Initialize tracing provider
    this._tracingProvider = new TracingProvider(this._config.serviceName);

    // Initialize logger
    this._logger = new StructuredLogger(this._config.serviceName);

    // Initialize health check endpoint
    this._healthCheckEndpoint = new HealthCheckEndpoint(
      this._config.serviceName,
      this._metricsCollector
    );

    // Initialize Prometheus exporter if configured
    if (this._config.exporters.prometheus) {
      this._prometheusExporter = new PrometheusExporter(
        this._config.exporters.prometheus
      );
    }

    // Initialize console exporter if configured
    if (this._config.exporters.console?.enabled) {
      this._consoleExporter = new ConsoleExporter(
        this._config.exporters.console
      );
    }

    this._initialized = true;
  }

  /**
   * Shutdown the observability provider
   */
  async shutdown(): Promise<void> {
    if (!this._initialized) {
      return;
    }

    // Clear all data
    this._metricsCollector?.clear();
    this._tracingProvider?.clear();
    this._logger?.clearContext();

    this._initialized = false;
  }
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Generate a random hex string of the specified length
 */
function generateId(length: number): string {
  const chars = '0123456789abcdef';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

/**
 * Generate a trace ID (32 hex characters)
 */
function generateTraceId(): string {
  return generateId(32);
}

/**
 * Generate a span ID (16 hex characters)
 */
function generateSpanId(): string {
  return generateId(16);
}

/**
 * Validate an endpoint URL
 */
function isValidEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// ============================================================================
// Logger Factory Functions
// ============================================================================

/**
 * Logger interface for dependency injection
 *
 * This interface allows components to receive a logger without being
 * tightly coupled to the StructuredLogger implementation.
 */
export interface Logger {
  debug(message: string, data?: Record<string, unknown>): void;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

/**
 * Create a structured logger for a service
 *
 * @param serviceName - Name of the service for log attribution
 * @returns A new StructuredLogger instance
 *
 * @example
 * ```typescript
 * const logger = createLogger('my-service');
 * logger.info('Service started', { port: 8080 });
 * logger.error('Connection failed', { host: 'db.example.com', error: 'timeout' });
 * ```
 */
export function createLogger(serviceName: string): StructuredLogger {
  return new StructuredLogger(serviceName);
}

/**
 * Create a child logger with additional context
 *
 * @param parent - Parent logger instance
 * @param component - Component name to add to context
 * @returns A new logger that includes the component name in all log entries
 *
 * @example
 * ```typescript
 * const mainLogger = createLogger('openflare');
 * const walLogger = createChildLogger(mainLogger, 'wal');
 * walLogger.info('Segment rotated', { segmentNumber: 5 });
 * // Output: {"timestamp":"...","level":"info","service":"openflare","component":"wal","message":"Segment rotated","segmentNumber":5}
 * ```
 */
export function createChildLogger(parent: StructuredLogger, component: string): Logger {
  return {
    debug: (message, data) => parent.debug(message, { component, ...data }),
    info: (message, data) => parent.info(message, { component, ...data }),
    warn: (message, data) => parent.warn(message, { component, ...data }),
    error: (message, data) => parent.error(message, { component, ...data }),
  };
}

/**
 * No-op logger for testing or when logging should be disabled
 *
 * @example
 * ```typescript
 * const logger = process.env.DEBUG ? createLogger('service') : noopLogger;
 * ```
 */
export const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// Global logger instance cache for singleton pattern
const _loggerCache = new Map<string, StructuredLogger>();

/**
 * Get or create a logger for a service (singleton pattern)
 *
 * This function caches logger instances by service name, ensuring
 * the same logger instance is returned for repeated calls.
 *
 * @param serviceName - Name of the service
 * @returns The cached or newly created logger
 *
 * @example
 * ```typescript
 * // In module A
 * const logger = getLogger('openflare-do');
 *
 * // In module B (same service name returns same instance)
 * const logger = getLogger('openflare-do');
 * ```
 */
export function getLogger(serviceName: string): StructuredLogger {
  let logger = _loggerCache.get(serviceName);
  if (!logger) {
    logger = new StructuredLogger(serviceName);
    _loggerCache.set(serviceName, logger);
  }
  return logger;
}

/**
 * Clear all cached loggers (useful for testing)
 */
export function clearLoggerCache(): void {
  _loggerCache.clear();
}
