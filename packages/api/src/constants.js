// @openflare/api - Constants and configuration values
/**
 * HTTP methods that require body validation
 */
export const BODY_METHODS = ['POST', 'PUT', 'PATCH'];
/**
 * Valid content types for request body
 */
export const VALID_CONTENT_TYPES = [
    'application/json',
    'multipart/form-data',
    'application/javascript',
    'application/x-www-form-urlencoded',
];
/**
 * Maximum script size in bytes (10MB)
 */
export const MAX_SCRIPT_SIZE = 10 * 1024 * 1024;
/**
 * Rate limit window in milliseconds (1 minute)
 */
export const RATE_LIMIT_WINDOW_MS = 60000;
/**
 * Default pagination settings
 */
export const PAGINATION = {
    DEFAULT_PAGE: 1,
    DEFAULT_PER_PAGE: 20,
    DEFAULT_LIMIT: 100,
};
/**
 * Default API paths
 */
export const API_PATHS = {
    PING: '/ping',
    HEALTH: '/health',
    VERSION: '/version',
    ACCOUNTS: '/accounts',
    WORKERS: '/workers',
    DURABLE_OBJECTS: '/durable_objects',
    TOKENS: '/user/tokens',
};
/**
 * API version information
 */
export const API_VERSION = {
    VERSION: '0.1.0-alpha.1',
    BUILD: 'openflare-dev',
};
/**
 * Default compatibility date for workers
 */
export const DEFAULT_COMPATIBILITY_DATE = '2024-01-01';
/**
 * Token expiration duration in milliseconds (1 hour)
 */
export const TOKEN_EXPIRATION_MS = 3600000;
/**
 * Tail session expiration duration in milliseconds (1 hour)
 */
export const TAIL_SESSION_EXPIRATION_MS = 3600000;
//# sourceMappingURL=constants.js.map