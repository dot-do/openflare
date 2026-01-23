/**
 * @openflare/api - Cloudflare-compatible API server for OpenFlare
 *
 * Provides a complete REST API server compatible with Cloudflare Workers API endpoints,
 * enabling local development and self-hosted deployments.
 *
 * @example Starting the API server
 * ```typescript
 * import { createApiServer } from '@openflare/api';
 *
 * // Create API server with default configuration
 * const server = await createApiServer({
 *   port: 8080,
 *   host: '0.0.0.0'
 * });
 *
 * console.log('OpenFlare API server running on http://localhost:8080');
 *
 * // Graceful shutdown
 * process.on('SIGTERM', async () => {
 *   await server.close();
 * });
 * ```
 *
 * @example Using authentication middleware
 * ```typescript
 * import { createAuthMiddleware, generateApiToken } from '@openflare/api';
 *
 * // Generate an API token
 * const token = await generateApiToken({
 *   accountId: 'account-123',
 *   userId: 'user-456',
 *   scopes: ['workers:write', 'r2:read'],
 *   expiresIn: '30d'
 * });
 *
 * console.log('API Token:', token);
 *
 * // Create auth middleware for your endpoints
 * const auth = createAuthMiddleware({
 *   tokenStore: myTokenStore,
 *   requiredScopes: ['workers:write']
 * });
 *
 * // Use in your route handlers
 * app.use('/api/workers', auth);
 * ```
 *
 * @example Managing Workers programmatically
 * ```typescript
 * import { createApiServer, WorkerdManager } from '@openflare/api';
 *
 * const server = await createApiServer({ port: 8080 });
 *
 * // Deploy a worker via API
 * const response = await fetch('http://localhost:8080/accounts/my-account/workers/scripts/my-worker', {
 *   method: 'PUT',
 *   headers: {
 *     'Authorization': `Bearer ${apiToken}`,
 *     'Content-Type': 'application/javascript'
 *   },
 *   body: `
 *     export default {
 *       async fetch(request) {
 *         return new Response('Hello from OpenFlare!');
 *       }
 *     }
 *   `
 * });
 *
 * console.log('Worker deployed:', response.ok);
 * ```
 *
 * @example Rate limiting and middleware
 * ```typescript
 * import {
 *   createApiServer,
 *   createRateLimiter,
 *   createAuditMiddleware,
 *   createRequestIdMiddleware
 * } from '@openflare/api';
 *
 * const server = await createApiServer({
 *   port: 8080,
 *   middleware: [
 *     // Add request IDs for tracing
 *     createRequestIdMiddleware(),
 *
 *     // Rate limit: 100 requests per minute
 *     createRateLimiter({
 *       windowMs: 60000,
 *       maxRequests: 100
 *     }),
 *
 *     // Audit all API calls
 *     createAuditMiddleware({
 *       logToConsole: true,
 *       store: auditLogStore
 *     })
 *   ]
 * });
 * ```
 *
 * @example Working with workerd
 * ```typescript
 * import { WorkerdManager, createWorkerdConfig } from '@openflare/api';
 *
 * // Create workerd manager
 * const manager = new WorkerdManager({
 *   workerdPath: '/usr/local/bin/workerd',
 *   configDir: './workerd-configs'
 * });
 *
 * // Create worker configuration
 * const config = createWorkerdConfig({
 *   name: 'my-worker',
 *   script: workerCode,
 *   bindings: {
 *     KV: { type: 'kv-namespace', id: 'kv-123' },
 *     DB: { type: 'd1-database', id: 'db-456' }
 *   },
 *   compatibility: {
 *     date: '2024-01-01',
 *     flags: ['nodejs_compat']
 *   }
 * });
 *
 * // Start workerd process
 * const process = await manager.start(config);
 *
 * // Stop when done
 * await manager.stop(process.pid);
 * ```
 *
 * @example Custom stores for testing
 * ```typescript
 * import {
 *   createWorkerStore,
 *   createDOStore,
 *   createTokenStore
 * } from '@openflare/api';
 *
 * // Create in-memory stores for testing
 * const workerStore = createWorkerStore();
 * const doStore = createDOStore();
 * const tokenStore = createTokenStore();
 *
 * // Add a worker
 * await workerStore.put({
 *   id: 'worker-123',
 *   name: 'my-worker',
 *   script: 'export default { ... }',
 *   createdAt: new Date()
 * });
 *
 * // Retrieve worker
 * const worker = await workerStore.get('worker-123');
 *
 * // List all workers
 * const workers = await workerStore.list();
 * ```
 *
 * @example Token-based authentication
 * ```typescript
 * import {
 *   generateApiToken,
 *   verifyApiToken,
 *   rollToken,
 *   disableToken
 * } from '@openflare/api';
 *
 * // Generate token with specific permissions
 * const token = await generateApiToken({
 *   accountId: 'acct-123',
 *   userId: 'user-456',
 *   scopes: ['workers:read', 'workers:write', 'd1:read'],
 *   expiresIn: '7d'
 * });
 *
 * // Verify token
 * const result = await verifyApiToken(token);
 * if (result.valid) {
 *   console.log('User:', result.userId);
 *   console.log('Scopes:', result.scopes);
 * }
 *
 * // Roll token (generate new, invalidate old)
 * const newToken = await rollToken(token);
 *
 * // Disable token
 * await disableToken(token);
 * ```
 *
 * @packageDocumentation
 */

// Server
export { createApiServer } from './server';

// Authentication
export {
  createAuthMiddleware,
  verifyApiToken,
  verifyApiTokenSafe,
  verifyApiKey,
  generateApiToken,
  getPermissionGroups,
  getPermissionGroupById,
  resolvePermissionScopes,
  rollToken,
  disableToken,
  validateTokenFormat,
  isTokenExpiredWithSkew,
  isTokenWithinMaxAge,
  PERMISSION_GROUPS,
  BearerTokenStrategy,
  ApiKeyStrategy,
  // Token validation constants
  TOKEN_PREFIX,
  MIN_TOKEN_LENGTH,
  MAX_TOKEN_LENGTH,
  TOKEN_CHARSET_REGEX,
  CLOCK_SKEW_TOLERANCE_MS,
  DEFAULT_ISSUER,
} from './auth/index';

// Auth types
export type {
  AuthResult,
  AuthenticatedUser,
  AuthError,
  AuthStrategy,
  AuthMiddlewareOptions,
  PermissionCheckOptions,
  GenerateTokenOptions,
  VerifyTokenOptions,
  TokenValidationResult,
  TokenValidationError,
  BearerTokenStrategyOptions,
} from './auth/index';

// Workerd integration
export {
  WorkerdManager,
  createWorkerdConfig,
  parseCapnpConfig,
} from './workerd';

// Middleware
export {
  createRateLimiter,
  clearRateLimits,
  createContentTypeValidator,
  createJsonBodyValidator,
  createPathValidator,
  createRequestIdMiddleware,
  createAuditMiddleware,
} from './middleware';

// Constants
export {
  BODY_METHODS,
  VALID_CONTENT_TYPES,
  MAX_SCRIPT_SIZE,
  RATE_LIMIT_WINDOW_MS,
  PAGINATION,
  API_PATHS,
  API_VERSION,
  DEFAULT_COMPATIBILITY_DATE,
  TOKEN_EXPIRATION_MS,
  TAIL_SESSION_EXPIRATION_MS,
} from './constants';

// Types
export type {
  // Server types
  ApiConfig,
  ApiServer,
  ApiResponse,
  ApiError,
  PaginationInfo,
  Logger,
  RateLimitConfig,
  AuditConfig,
  AuditEvent,

  // Worker types
  WorkerScript,
  WorkerModule,
  WorkerMetadata,
  WorkerBinding,
  WorkerSettings,
  WorkerSecret,
  WorkerVersion,
  CronSchedule,
  TailSession,

  // Durable Object types
  DONamespace,
  DOObject,
  DOAlarm,
  DOWebSocket,
  DOMigration,
  DOAnalytics,

  // Authentication types
  AuthConfig,
  ApiToken,
  ApiKey,
  Permission,
  PermissionGroup,
  TokenPolicy,
  TokenCondition,
  CreateTokenRequest,

  // Workerd types
  WorkerdManagerOptions,
  WorkerdConfig,
  WorkerdWorkerConfig,
  WorkerdProcess,
  WorkerdBinding,
  SocketConfig,
  ResourceLimits,
  DurableObjectConfig,
  ParsedCapnpConfig,

  // Store types
  WorkerStore,
  DOStore,
  TokenStore,

  // Context types
  ApiContext,
  StoresConfig,
} from './types';

// Stores (for testing/advanced usage)
export {
  createWorkerStore,
  createDOStore,
  createTokenStore,
  getWorkerStore,
  getDOStore,
  getTokenStore,
  getWorkerStoreFromContext,
  getDOStoreFromContext,
  getTokenStoreFromContext,
  resetStores,
  validateTokenExpiration,
} from './store';

export type {
  TokenExpirationResult,
  ValidateTokenExpirationOptions,
} from './store';

// Utilities
export {
  successResponse,
  errorResponse,
  singleError,
  getPaginationParams,
  paginateResults,
  cursorPaginateResults,
  generateId,
  generateEtag,
  generateRequestId,
  validateScript,
  validateScriptSize,
  extractHandlers,
  hasPermission,
  getRequiredPermission,
  ErrorCodes,
} from './utils';
