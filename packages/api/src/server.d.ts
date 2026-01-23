import type { ApiConfig, ApiServer } from './types';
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
export declare function createApiServer(config: ApiConfig): ApiServer;
//# sourceMappingURL=server.d.ts.map