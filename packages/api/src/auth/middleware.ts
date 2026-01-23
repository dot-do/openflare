// @openflare/api - Authentication middleware

import type { MiddlewareHandler, Context } from 'hono';
import type { AuthMiddlewareOptions, AuthStrategy, AuthResult, AuthenticatedUser } from './types';
import { BearerTokenStrategy } from './strategies/bearer-token';
import { ApiKeyStrategy, checkPartialApiKeyAuth } from './strategies/api-key';
import {
  errorResponse,
  singleError,
  generateId,
  hasPermission,
  getRequiredPermission,
  ErrorCodes,
} from '../utils';

/**
 * Creates an authentication middleware handler
 *
 * The middleware supports multiple authentication strategies and can be
 * extended with custom strategies.
 *
 * Rate Limiting Integration Points:
 * ---------------------------------
 * The middleware provides hooks where rate limiting should be integrated:
 *
 * 1. onBeforeAuth: Check IP-based rate limits before processing authentication
 *    to prevent brute force attacks before any expensive operations.
 *
 * 2. onAfterAuth: Update per-token/per-key rate limit counters after successful
 *    authentication. This is the primary enforcement point.
 *
 * 3. onAuthFailure: Track failed authentication attempts per IP address.
 *    Implement exponential backoff for repeated failures.
 *
 * Rate Limit Response Format:
 * - Status: 429 Too Many Requests
 * - Headers:
 *   - Retry-After: seconds until rate limit resets
 *   - X-RateLimit-Limit: total requests allowed per window
 *   - X-RateLimit-Remaining: requests remaining in current window
 *   - X-RateLimit-Reset: Unix timestamp when the window resets
 *
 * @param options - Middleware configuration options
 * @returns Hono middleware handler
 *
 * @example
 * ```typescript
 * // Basic usage with default strategies
 * const authMiddleware = createAuthMiddleware({
 *   publicPaths: ['/health', '/version']
 * });
 *
 * // With custom strategies
 * const authMiddleware = createAuthMiddleware({
 *   strategies: [
 *     new JwtStrategy(),
 *     new BearerTokenStrategy(),
 *     new ApiKeyStrategy()
 *   ]
 * });
 *
 * // With hooks
 * const authMiddleware = createAuthMiddleware({
 *   onAfterAuth: (c, user) => {
 *     console.log(`User ${user.id} authenticated`);
 *   }
 * });
 * ```
 */
export function createAuthMiddleware(options: AuthMiddlewareOptions = {}): MiddlewareHandler {
  const publicPaths = options.publicPaths || [];

  // Build strategy list - use spread to conditionally include verifyToken
  const strategyOptions = options.verifyToken ? { verifyToken: options.verifyToken } : {};
  const strategies: AuthStrategy[] = options.strategies || [
    new BearerTokenStrategy(strategyOptions),
    new ApiKeyStrategy(),
  ];

  return async (c, next) => {
    const path = new URL(c.req.url).pathname;

    // Check if path is public
    if (isPublicPath(path, publicPaths)) {
      await next();
      return;
    }

    // Check onBeforeAuth hook
    if (options.onBeforeAuth) {
      const shouldAuth = await options.onBeforeAuth(c);
      if (!shouldAuth) {
        await next();
        return;
      }
    }

    // Try each strategy in order
    let result: AuthResult | null = null;

    for (const strategy of strategies) {
      if (strategy.canHandle(c)) {
        result = await strategy.authenticate(c);
        break;
      }
    }

    // Check for partial API key auth
    if (!result) {
      const partialResult = checkPartialApiKeyAuth(c);
      if (partialResult) {
        result = partialResult;
      }
    }

    // No strategy could handle the request
    if (!result) {
      return c.json(
        errorResponse(singleError(ErrorCodes.AUTHENTICATION_ERROR, 'Missing Authorization header')),
        401
      );
    }

    // Authentication failed
    if (!result.success) {
      if (options.onAuthFailure) {
        await options.onAuthFailure(c, result.error!);
      }
      return c.json(
        errorResponse(singleError(result.error!.code, result.error!.message)),
        401
      );
    }

    // Authentication succeeded
    const user = result.user!;

    // Check permissions for the request
    const permCheck = checkPermissions(c, user, path);
    if (permCheck) {
      return permCheck;
    }

    // Check account access
    const accountCheck = checkAccountAccess(c, user, path);
    if (accountCheck) {
      return accountCheck;
    }

    // Set user context
    setUserContext(c, user);

    // Call onAfterAuth hook
    if (options.onAfterAuth) {
      await options.onAfterAuth(c, user);
    }

    await next();
    return;
  };
}

/**
 * Checks if the path is in the public paths list
 */
function isPublicPath(path: string, publicPaths: string[]): boolean {
  return publicPaths.some(p => path === p || path.startsWith(p + '/'));
}

/**
 * Checks if the user has required permissions for the request
 */
function checkPermissions(c: Context, user: AuthenticatedUser, path: string): Response | null {
  const { resource, action } = getRequiredPermission(c.req.method, path);

  if (!hasPermission(user.permissions, resource, action)) {
    return c.json(
      errorResponse(singleError(ErrorCodes.INSUFFICIENT_PERMISSIONS, 'Insufficient permissions for this action')),
      403
    ) as unknown as Response;
  }

  return null;
}

/**
 * Checks if the user has access to the requested account
 */
function checkAccountAccess(c: Context, user: AuthenticatedUser, path: string): Response | null {
  const accountIdMatch = path.match(/\/accounts\/([^/]+)/);

  if (accountIdMatch) {
    const requestedAccountId = accountIdMatch[1];
    if (requestedAccountId && !user.accountIds.includes('*') && !user.accountIds.includes(requestedAccountId)) {
      return c.json(
        errorResponse(singleError(ErrorCodes.ACCOUNT_NOT_AUTHORIZED, 'Account not authorized for this token')),
        403
      ) as unknown as Response;
    }
  }

  return null;
}

/**
 * Sets the authenticated user in the request context
 */
function setUserContext(c: Context, user: AuthenticatedUser): void {
  const userContext: { id: string; accountIds: string[]; permissions: string[]; tokenId?: string } = {
    id: user.id,
    accountIds: user.accountIds,
    permissions: user.permissions,
  };
  if (user.tokenId) {
    userContext.tokenId = user.tokenId;
  }
  c.set('apiContext', {
    requestId: c.get('apiContext')?.requestId || generateId(),
    user: userContext,
  });
}
