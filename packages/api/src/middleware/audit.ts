// @openflare/api - Audit logging middleware

import type { MiddlewareHandler } from 'hono';
import type { AuditConfig, AuditEvent } from '../types';

/**
 * Creates middleware that logs audit events for API requests
 *
 * @param config - Audit configuration with event handler
 * @returns Hono middleware handler
 *
 * @example
 * ```typescript
 * app.use('/api/*', createAuditMiddleware({
 *   enabled: true,
 *   onEvent: (event) => console.log('Audit:', event)
 * }));
 * ```
 */
export function createAuditMiddleware(config: AuditConfig): MiddlewareHandler {
  return async (c, next) => {
    const startTime = Date.now();
    await next();

    if (!config.enabled) return;

    const context = c.get('apiContext');
    const event: AuditEvent = {
      type: 'auth',
      action: 'authenticate',
      tokenId: context?.user?.tokenId || 'anonymous',
      timestamp: new Date().toISOString(),
      success: c.res.status < 400,
    };

    if (c.res.status >= 400) {
      event.success = false;
      event.error = `HTTP ${c.res.status}`;
    }

    config.onEvent?.(event);
  };
}
