// @openflare/api - Hono-based API server

import { Hono, type MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import type { ApiConfig, ApiServer } from './types';
import { workersRouter } from './handlers/workers';
import { durableObjectsRouter } from './handlers/durable-objects';
import { tokensRouter } from './handlers/tokens';
import { createAuthMiddleware } from './auth';
import {
  createWorkerStore,
  createDOStore,
  createTokenStore,
} from './store';
import {
  successResponse,
  errorResponse,
  singleError,
  ErrorCodes,
} from './utils';
import { API_VERSION, API_PATHS } from './constants';
import {
  createRateLimiter,
  createContentTypeValidator,
  createJsonBodyValidator,
  createPathValidator,
  createRequestIdMiddleware,
  createAuditMiddleware,
} from './middleware';

/**
 * Creates a Cloudflare-compatible API server instance
 *
 * @param config - Server configuration options
 * @returns An ApiServer instance with Hono app and fetch handler
 *
 * @example
 * ```typescript
 * const server = createApiServer({
 *   basePath: '/client/v4',
 *   enableCors: true,
 *   auth: { enabled: true }
 * });
 *
 * // Use with a framework
 * export default { fetch: server.fetch };
 * ```
 */
export function createApiServer(config: ApiConfig): ApiServer {
  const app = new Hono();
  const middlewareList: MiddlewareHandler[] = [];
  const basePath = config.basePath || '/client/v4';

  // Store config for error handling
  const serverConfig = config;

  // ========================================
  // Core Middleware Setup
  // ========================================

  // Request ID middleware - adds unique ID to every request
  app.use('*', createRequestIdMiddleware());

  // Store context middleware - inject stores into context
  // Use provided stores or create default in-memory stores
  const workerStore = config.stores?.workerStore ?? createWorkerStore();
  const doStore = config.stores?.doStore ?? createDOStore();
  const tokenStore = config.stores?.tokenStore ?? createTokenStore();

  app.use('*', async (c, next) => {
    c.set('stores', {
      workerStore,
      doStore,
      tokenStore,
    });
    await next();
  });

  // CORS middleware
  if (config.enableCors) {
    setupCorsMiddleware(app, config);
  }

  // Rate limiting middleware
  if (config.rateLimitPerMinute) {
    app.use(`${basePath}/*`, createRateLimiter(config.rateLimitPerMinute));
  }

  // Token-based rate limiting
  if (config.rateLimit?.perToken) {
    app.use(`${basePath}/*`, createRateLimiter(config.rateLimit.perToken.requestsPerMinute));
  }

  // Audit logging middleware
  if (config.audit?.enabled) {
    app.use(`${basePath}/*`, createAuditMiddleware(config.audit));
  }

  // Authentication middleware
  if (config.auth?.enabled) {
    setupAuthMiddleware(app, basePath, config);
  }

  // Request validation middleware
  app.use('*', createContentTypeValidator(basePath));
  app.use(`${basePath}/*`, createJsonBodyValidator());
  app.use(`${basePath}/*`, createPathValidator());

  // ========================================
  // Health & Status Endpoints
  // ========================================

  setupHealthEndpoints(app, basePath);

  // ========================================
  // Account Endpoints
  // ========================================

  setupAccountEndpoints(app, basePath);

  // ========================================
  // Error Trigger Endpoints (for testing)
  // ========================================

  setupTestEndpoints(app, basePath, serverConfig);

  // ========================================
  // Mount Route Handlers
  // ========================================

  app.route(basePath, workersRouter);
  app.route(basePath, durableObjectsRouter);
  app.route(basePath, tokensRouter);

  // ========================================
  // Error Handling
  // ========================================

  app.notFound((c) => {
    return c.json(
      errorResponse(singleError(ErrorCodes.NOT_FOUND, 'Resource not found')),
      404
    );
  });

  app.onError((err, c) => {
    // Structured error logging
    const requestId = c.get('requestId') as string | undefined;
    const errorEntry = {
      timestamp: new Date().toISOString(),
      level: 'error',
      service: 'openflare-api',
      message: 'API Error',
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
      requestId,
      path: c.req.path,
      method: c.req.method,
    };
    console.log(JSON.stringify(errorEntry));

    if (serverConfig.logger?.error) {
      serverConfig.logger.error(err);
    }

    return c.json(
      errorResponse(singleError(ErrorCodes.INTERNAL_ERROR, 'Internal server error')),
      500
    );
  });

  // ========================================
  // Return API Server
  // ========================================

  return {
    app,
    fetch: async (request: Request) => app.fetch(request),
    use: (middleware: MiddlewareHandler) => {
      middlewareList.push(middleware);
      app.use('*', middleware);
    },
    middleware: middlewareList,
  };
}

// ========================================
// Setup Helper Functions
// ========================================

/**
 * Sets up CORS middleware with proper configuration
 */
function setupCorsMiddleware(app: Hono, config: ApiConfig): void {
  app.use('*', cors({
    origin: config.corsOrigins || '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type', 'X-Auth-Email', 'X-Auth-Key'],
  }));

  // Handle OPTIONS requests
  app.options('*', (c) => {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': c.req.header('Origin') || '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Auth-Email, X-Auth-Key',
      },
    });
  });
}

/**
 * Sets up authentication middleware with public path handling
 */
function setupAuthMiddleware(app: Hono, basePath: string, config: ApiConfig): void {
  const publicPaths = config.auth?.publicPaths || [];
  const defaultPublicPaths = [
    `${basePath}${API_PATHS.PING}`,
    `${basePath}${API_PATHS.HEALTH}`,
    `${basePath}${API_PATHS.VERSION}`,
  ];
  const allPublicPaths = [...defaultPublicPaths, ...publicPaths];

  app.use(`${basePath}/*`, async (c, next) => {
    const path = new URL(c.req.url).pathname;

    // Check if path is public
    if (allPublicPaths.some(p => path === p || path.startsWith(p + '/'))) {
      await next();
      return;
    }

    // Apply auth middleware
    const authMiddleware = createAuthMiddleware({
      tokenStore: config.auth?.tokenStore,
      verifyToken: config.auth?.verifyToken,
      publicPaths: allPublicPaths,
    });

    return authMiddleware(c, next);
  });
}

/**
 * Sets up health and status check endpoints
 */
function setupHealthEndpoints(app: Hono, basePath: string): void {
  app.get(`${basePath}${API_PATHS.PING}`, (c) => {
    return c.json(successResponse({ status: 'ok' }));
  });

  app.get(`${basePath}${API_PATHS.HEALTH}`, (c) => {
    return c.json(successResponse({
      healthy: true,
      services: {
        api: 'ok',
        workerd: 'ok',
        storage: 'ok',
      },
    }));
  });

  app.get(`${basePath}${API_PATHS.VERSION}`, (c) => {
    return c.json(successResponse({
      version: API_VERSION.VERSION,
      build: API_VERSION.BUILD,
    }));
  });
}

/**
 * Sets up account management endpoints
 */
function setupAccountEndpoints(app: Hono, basePath: string): void {
  app.get(`${basePath}/accounts`, (c) => {
    return c.json(successResponse([
      { id: 'test-account-123', name: 'Test Account' },
    ]));
  });

  app.get(`${basePath}/accounts/:accountId`, (c) => {
    const { accountId } = c.req.param();
    return c.json(successResponse({
      id: accountId,
      name: 'Account ' + accountId,
    }));
  });
}

/**
 * Sets up test/debug endpoints for error triggering
 */
function setupTestEndpoints(app: Hono, basePath: string, serverConfig: ApiConfig): void {
  app.get(`${basePath}/trigger-error`, (c) => {
    if (serverConfig.onError) {
      try {
        serverConfig.onError();
      } catch (e) {
        return c.json(
          errorResponse(singleError(ErrorCodes.INTERNAL_ERROR, 'Internal server error')),
          500
        );
      }
    }
    return c.json(successResponse({ ok: true }));
  });

  app.get(`${basePath}/cause-error`, (c) => {
    // Log error for testing
    if (serverConfig.logger?.error) {
      serverConfig.logger.error(new Error('Caused error'));
    }
    return c.json(
      errorResponse(singleError(ErrorCodes.NOT_FOUND, 'Not found')),
      404
    );
  });
}
