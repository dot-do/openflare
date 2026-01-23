// @openflare/api - Authentication (re-exports for backward compatibility)
//
// This module re-exports from the new auth/ directory structure.
// For new code, prefer importing directly from './auth' (the directory).

export {
  // Middleware
  createAuthMiddleware,

  // Token management
  verifyApiToken,
  verifyApiKey,
  generateApiToken,

  // Permissions
  getPermissionGroups,

  // Types
  type AuthResult,
  type AuthenticatedUser,
  type AuthError,
  type AuthStrategy,
  type AuthMiddlewareOptions,
} from './auth/index';

// AuthMiddlewareOptions is already exported from auth/index
