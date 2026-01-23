import type { MiddlewareHandler } from 'hono';
import type { AuditConfig } from '../types';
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
export declare function createAuditMiddleware(config: AuditConfig): MiddlewareHandler;
//# sourceMappingURL=audit.d.ts.map