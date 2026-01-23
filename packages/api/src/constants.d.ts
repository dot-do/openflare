/**
 * HTTP methods that require body validation
 */
export declare const BODY_METHODS: readonly ["POST", "PUT", "PATCH"];
/**
 * Valid content types for request body
 */
export declare const VALID_CONTENT_TYPES: readonly ["application/json", "multipart/form-data", "application/javascript", "application/x-www-form-urlencoded"];
/**
 * Maximum script size in bytes (10MB)
 */
export declare const MAX_SCRIPT_SIZE: number;
/**
 * Rate limit window in milliseconds (1 minute)
 */
export declare const RATE_LIMIT_WINDOW_MS = 60000;
/**
 * Default pagination settings
 */
export declare const PAGINATION: {
    readonly DEFAULT_PAGE: 1;
    readonly DEFAULT_PER_PAGE: 20;
    readonly DEFAULT_LIMIT: 100;
};
/**
 * Default API paths
 */
export declare const API_PATHS: {
    readonly PING: "/ping";
    readonly HEALTH: "/health";
    readonly VERSION: "/version";
    readonly ACCOUNTS: "/accounts";
    readonly WORKERS: "/workers";
    readonly DURABLE_OBJECTS: "/durable_objects";
    readonly TOKENS: "/user/tokens";
};
/**
 * API version information
 */
export declare const API_VERSION: {
    readonly VERSION: "0.1.0-alpha.1";
    readonly BUILD: "openflare-dev";
};
/**
 * Default compatibility date for workers
 */
export declare const DEFAULT_COMPATIBILITY_DATE = "2024-01-01";
/**
 * Token expiration duration in milliseconds (1 hour)
 */
export declare const TOKEN_EXPIRATION_MS = 3600000;
/**
 * Tail session expiration duration in milliseconds (1 hour)
 */
export declare const TAIL_SESSION_EXPIRATION_MS = 3600000;
//# sourceMappingURL=constants.d.ts.map