/**
 * @openflare/runtime observability tests (RED PHASE)
 *
 * These tests verify OpenTelemetry integration for:
 * - Metrics (request count, latency, error rate)
 * - Tracing (spans across DO calls)
 * - Logging (structured logs with correlation IDs)
 * - Health checks (metrics endpoint exposure)
 *
 * RED PHASE: All tests will FAIL until implementation exists.
 * The tests will fail with clear error messages indicating what needs to be implemented.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  OpenFlareRuntime,
  type RuntimeConfig,
} from '../src/index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function createTestConfig(
  overrides: Partial<RuntimeConfig> = {}
): RuntimeConfig {
  return {
    instanceId: 'test-instance-1',
    iceberg: {
      endpoint: 'https://s3.test.com',
      bucket: 'test-bucket',
      accessKeyId: 'test-key',
      secretAccessKey: 'test-secret',
      basePath: 'test',
    },
    ...overrides,
  };
}

// Helper to import observability module (will fail in RED phase)
async function importObservability() {
  return import('../src/observability/index.js');
}

// ============================================================================
// OpenTelemetry Provider Configuration Tests
// ============================================================================

describe('ObservabilityProvider', () => {
  describe('initialization', () => {
    it('[RED] should create provider with valid config', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'openflare-runtime',
        serviceVersion: '0.1.0',
        exporters: {
          otlp: {
            endpoint: 'http://localhost:4318',
            protocol: 'http/protobuf',
          },
        },
      });

      expect(provider).toBeDefined();
      expect(provider.serviceName).toBe('openflare-runtime');
      expect(provider.isInitialized).toBe(false);
    });

    it('[RED] should initialize successfully with OTLP exporter', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'openflare-runtime',
        serviceVersion: '0.1.0',
        exporters: {
          otlp: { endpoint: 'http://localhost:4318' },
        },
      });

      await provider.initialize();

      expect(provider.isInitialized).toBe(true);
      expect(provider.metricsCollector).toBeDefined();
      expect(provider.tracingProvider).toBeDefined();
      expect(provider.logger).toBeDefined();

      await provider.shutdown();
    });

    it('[RED] should support Prometheus exporter configuration', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'openflare-runtime',
        serviceVersion: '0.1.0',
        exporters: {
          prometheus: {
            port: 9464,
            endpoint: '/metrics',
          },
        },
      });

      await provider.initialize();

      expect(provider.prometheusExporter).toBeDefined();
      expect(provider.prometheusExporter.port).toBe(9464);
      expect(provider.prometheusExporter.endpoint).toBe('/metrics');

      await provider.shutdown();
    });

    it('[RED] should support console exporter for development', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'openflare-runtime',
        serviceVersion: '0.1.0',
        exporters: {
          console: { enabled: true },
        },
      });

      await provider.initialize();

      expect(provider.consoleExporter).toBeDefined();

      await provider.shutdown();
    });

    it('[RED] should fail initialization with invalid OTLP endpoint', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: {
          otlp: { endpoint: 'invalid://endpoint' },
        },
      });

      await expect(provider.initialize()).rejects.toThrow('Invalid OTLP endpoint');
    });

    it('[RED] should shutdown gracefully', async () => {
      const { ObservabilityProvider } = await importObservability();

      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: {
          otlp: { endpoint: 'http://localhost:4318' },
        },
      });

      await provider.initialize();
      await provider.shutdown();

      expect(provider.isInitialized).toBe(false);
    });
  });
});

// ============================================================================
// Metrics Collection Tests
// ============================================================================

describe('MetricsCollector', () => {
  describe('request metrics', () => {
    it('[RED] should track request count', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.recordRequest('getOrCreate', 'success');
      metrics.recordRequest('getOrCreate', 'success');
      metrics.recordRequest('persist', 'success');

      const data = await metrics.collect();
      const requestCount = data.find((m: any) => m.name === 'openflare_requests_total');

      expect(requestCount).toBeDefined();
      expect(requestCount.value).toBe(3);

      await provider.shutdown();
    });

    it('[RED] should track request count by operation and status', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.recordRequest('getOrCreate', 'success');
      metrics.recordRequest('getOrCreate', 'success');
      metrics.recordRequest('persist', 'error');

      const data = await metrics.collect();
      const getOrCreateMetrics = data.filter(
        (m: any) => m.name === 'openflare_requests_total' && m.labels?.operation === 'getOrCreate'
      );
      const successMetrics = data.filter(
        (m: any) => m.name === 'openflare_requests_total' && m.labels?.status === 'success'
      );

      expect(getOrCreateMetrics.length).toBeGreaterThan(0);
      expect(successMetrics.length).toBeGreaterThan(0);

      await provider.shutdown();
    });
  });

  describe('latency metrics', () => {
    it('[RED] should record request latency', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.recordLatency('getOrCreate', 150);

      const data = await metrics.collect();
      const latency = data.find((m: any) => m.name === 'openflare_request_latency_ms');

      expect(latency).toBeDefined();
      expect(latency.value).toBeGreaterThanOrEqual(150);

      await provider.shutdown();
    });

    it('[RED] should calculate latency percentiles', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      // Record multiple latencies
      for (let i = 0; i < 100; i++) {
        metrics.recordLatency('test', Math.random() * 1000);
      }

      const data = await metrics.collect();
      const p50 = data.find(
        (m: any) => m.name === 'openflare_request_latency_ms' && m.labels?.percentile === 'p50'
      );
      const p95 = data.find(
        (m: any) => m.name === 'openflare_request_latency_ms' && m.labels?.percentile === 'p95'
      );
      const p99 = data.find(
        (m: any) => m.name === 'openflare_request_latency_ms' && m.labels?.percentile === 'p99'
      );

      expect(p50).toBeDefined();
      expect(p95).toBeDefined();
      expect(p99).toBeDefined();

      await provider.shutdown();
    });

    it('[RED] should track latency histogram', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.recordLatency('test', 50);
      metrics.recordLatency('test', 150);
      metrics.recordLatency('test', 500);

      const data = await metrics.collect();
      const histogram = data.find((m: any) => m.name === 'openflare_request_latency_histogram');

      expect(histogram).toBeDefined();
      expect(histogram.type).toBe('histogram');

      await provider.shutdown();
    });
  });

  describe('error rate metrics', () => {
    it('[RED] should track error count by type', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.recordError('LockContentionError', 'getOrCreate');
      metrics.recordError('PersistenceError', 'persist');
      metrics.recordError('LockContentionError', 'getOrCreate');

      const data = await metrics.collect();
      const errorCount = data.find((m: any) => m.name === 'openflare_errors_total');

      expect(errorCount).toBeDefined();
      expect(errorCount.value).toBe(3);

      await provider.shutdown();
    });

    it('[RED] should calculate error rate percentage', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      // Record successes and errors (90 success, 10 errors)
      for (let i = 0; i < 90; i++) {
        metrics.recordRequest('test', 'success');
      }
      for (let i = 0; i < 10; i++) {
        metrics.recordError('TestError', 'test');
      }

      const data = await metrics.collect();
      const errorRate = data.find((m: any) => m.name === 'openflare_error_rate');

      expect(errorRate).toBeDefined();
      expect(errorRate.value).toBeCloseTo(0.1, 1); // ~10% error rate

      await provider.shutdown();
    });
  });

  describe('custom metrics', () => {
    it('[RED] should support custom counter metrics', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.createCounter('custom_do_created_total', 'Total DOs created', ['className']);
      metrics.incrementCounter('custom_do_created_total', 1, { className: 'Counter' });
      metrics.incrementCounter('custom_do_created_total', 2, { className: 'User' });

      const data = await metrics.collect();
      const counterMetric = data.find(
        (m: any) => m.name === 'custom_do_created_total' && m.labels?.className === 'Counter'
      );

      expect(counterMetric).toBeDefined();
      expect(counterMetric.value).toBe(1);

      await provider.shutdown();
    });

    it('[RED] should support custom gauge metrics', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.createGauge('active_do_instances', 'Number of active DO instances');
      metrics.setGauge('active_do_instances', 5);
      metrics.setGauge('active_do_instances', 10);

      const data = await metrics.collect();
      const gauge = data.find((m: any) => m.name === 'active_do_instances');

      expect(gauge).toBeDefined();
      expect(gauge.value).toBe(10);

      await provider.shutdown();
    });

    it('[RED] should support custom histogram metrics', async () => {
      const { ObservabilityProvider } = await importObservability();
      const provider = new ObservabilityProvider({
        serviceName: 'test',
        serviceVersion: '1.0.0',
        exporters: { console: { enabled: true } },
      });

      await provider.initialize();
      const metrics = provider.metricsCollector;

      metrics.createHistogram(
        'state_size_bytes',
        'Size of DO state in bytes',
        [100, 1000, 10000, 100000]
      );
      metrics.recordHistogram('state_size_bytes', 500);
      metrics.recordHistogram('state_size_bytes', 5000);

      const data = await metrics.collect();
      const histogram = data.find((m: any) => m.name === 'state_size_bytes');

      expect(histogram).toBeDefined();
      expect(histogram.type).toBe('histogram');

      await provider.shutdown();
    });
  });
});

// ============================================================================
// Distributed Tracing Tests
// ============================================================================

describe('TracingProvider', () => {
  it('[RED] should create root and nested spans', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const tracer = provider.tracingProvider;

    const rootSpan = tracer.startSpan('root.operation');
    const childSpan = tracer.startSpan('child.operation', { parent: rootSpan });

    expect(rootSpan.traceId).toBeDefined();
    expect(childSpan.traceId).toBe(rootSpan.traceId);
    expect(childSpan.parentSpanId).toBe(rootSpan.spanId);

    rootSpan.end();
    childSpan.end();
    await provider.shutdown();
  });

  it('[RED] should add attributes and events to spans', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const tracer = provider.tracingProvider;

    const span = tracer.startSpan('test.operation');
    span.setAttribute('do.id', 'counter-123');
    span.setAttribute('do.className', 'Counter');
    span.addEvent('lock.acquired', { epoch: 42 });
    span.addEvent('state.loaded', { size: 1024 });

    expect(span.attributes['do.id']).toBe('counter-123');
    expect(span.events).toHaveLength(2);
    expect(span.events[0].name).toBe('lock.acquired');

    span.end();
    await provider.shutdown();
  });

  it('[RED] should trace DO lifecycle operations', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const tracer = provider.tracingProvider;

    const rootSpan = tracer.startSpan('do.getOrCreate');
    const lockSpan = tracer.startSpan('lock.acquire', { parent: rootSpan });
    lockSpan.end();
    const loadSpan = tracer.startSpan('state.load', { parent: rootSpan });
    loadSpan.end();
    rootSpan.end();

    expect(lockSpan.parentSpanId).toBe(rootSpan.spanId);
    expect(loadSpan.parentSpanId).toBe(rootSpan.spanId);

    await provider.shutdown();
  });

  it('[RED] should propagate trace context across DO calls', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const tracer = provider.tracingProvider;

    const span1 = tracer.startSpan('do.method1');
    const context = tracer.extractContext(span1);
    const span2 = tracer.startSpan('do.method2', { context });

    expect(span2.traceId).toBe(span1.traceId);
    expect(span2.parentSpanId).toBe(span1.spanId);

    span1.end();
    span2.end();
    await provider.shutdown();
  });
});

// ============================================================================
// Structured Logging Tests
// ============================================================================

describe('StructuredLogger', () => {
  it('[RED] should log with correlation IDs', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const logger = provider.logger;

    const correlationId = logger.generateCorrelationId();
    logger.withCorrelationId(correlationId);

    const spy = vi.spyOn(console, 'log');
    logger.info('Test message');

    expect(spy).toHaveBeenCalled();
    const logOutput = JSON.stringify(spy.mock.calls[0]);
    expect(logOutput).toContain(correlationId);

    spy.mockRestore();
    await provider.shutdown();
  });

  it('[RED] should log structured data', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const logger = provider.logger;

    const spy = vi.spyOn(console, 'log');
    logger.info('DO created', {
      doId: 'counter-123',
      className: 'Counter',
    });

    expect(spy).toHaveBeenCalled();
    const logOutput = JSON.stringify(spy.mock.calls[0]);
    expect(logOutput).toContain('counter-123');

    spy.mockRestore();
    await provider.shutdown();
  });

  it('[RED] should include trace context in logs', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await provider.initialize();
    const logger = provider.logger;
    const tracer = provider.tracingProvider;

    const span = tracer.startSpan('test.operation');
    logger.withTraceContext(span);

    const spy = vi.spyOn(console, 'log');
    logger.info('Test with trace');

    expect(spy).toHaveBeenCalled();
    const logOutput = JSON.stringify(spy.mock.calls[0]);
    expect(logOutput).toContain(span.traceId);

    spy.mockRestore();
    span.end();
    await provider.shutdown();
  });
});

// ============================================================================
// Health Check Endpoint Tests
// ============================================================================

describe('HealthCheckEndpoint', () => {
  it('[RED] should expose /health endpoint', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: {
        prometheus: { port: 9464, endpoint: '/metrics' },
      },
    });

    await provider.initialize();
    const healthCheck = provider.healthCheckEndpoint;

    const response = await healthCheck.handle('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'healthy',
      timestamp: expect.any(String),
    });

    await provider.shutdown();
  });

  it('[RED] should expose /metrics endpoint with Prometheus format', async () => {
    const { ObservabilityProvider } = await importObservability();
    const provider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: {
        prometheus: { port: 9464, endpoint: '/metrics' },
      },
    });

    await provider.initialize();
    const metrics = provider.metricsCollector;
    const healthCheck = provider.healthCheckEndpoint;

    // Record some metrics
    metrics.recordRequest('test', 'success');
    metrics.recordLatency('test', 100);

    const response = await healthCheck.handle('/metrics');

    expect(response.status).toBe(200);
    expect(response.headers?.['Content-Type']).toBe('text/plain; version=0.0.4');
    expect(response.body).toContain('# HELP openflare_requests_total');
    expect(response.body).toContain('# TYPE openflare_requests_total counter');

    await provider.shutdown();
  });
});

// ============================================================================
// Runtime Integration Tests
// ============================================================================

describe('OpenFlareRuntime with Observability', () => {
  it('[RED] should integrate observability provider with runtime', async () => {
    const { ObservabilityProvider } = await importObservability();
    const obsProvider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await obsProvider.initialize();

    const runtime = new OpenFlareRuntime({
      ...createTestConfig(),
      observability: obsProvider as any,
    });

    await runtime.initialize();

    expect((runtime as any).observability).toBeDefined();
    expect((runtime as any).observability).toBe(obsProvider);

    await runtime.shutdown({ persist: false });
    await obsProvider.shutdown();
  });

  it('[RED] should automatically record metrics for DO operations', async () => {
    const { ObservabilityProvider } = await importObservability();
    const obsProvider = new ObservabilityProvider({
      serviceName: 'test',
      serviceVersion: '1.0.0',
      exporters: { console: { enabled: true } },
    });

    await obsProvider.initialize();

    const runtime = new OpenFlareRuntime({
      ...createTestConfig(),
      observability: obsProvider as any,
    });

    await runtime.initialize();
    await runtime.getOrCreate('test-1', 'Counter');
    await runtime.getOrCreate('test-2', 'User');

    const metrics = await obsProvider.metricsCollector.collect();
    const getOrCreateMetric = metrics.find(
      (m: any) => m.name === 'openflare_requests_total' && m.labels?.operation === 'getOrCreate'
    );

    expect(getOrCreateMetric).toBeDefined();
    expect(getOrCreateMetric.value).toBeGreaterThanOrEqual(2);

    await runtime.shutdown({ persist: false });
    await obsProvider.shutdown();
  });
});
