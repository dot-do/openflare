# @openflare/api

Cloudflare-compatible API server for OpenFlare. Provides HTTP endpoints, authentication, middleware, and workerd process management.

## Installation

```bash
npm install @openflare/api
```

## Basic Usage

```typescript
import { createApiServer, createAuthMiddleware } from '@openflare/api';

// Create an API server
const server = createApiServer({
  port: 8787,
  auth: {
    type: 'bearer',
    secret: process.env.API_SECRET,
  },
});

// Start the server
await server.start();
```

## API Overview

### Server

- `createApiServer(config)` - Create a new API server instance

### Authentication

- `createAuthMiddleware(options)` - Create authentication middleware
- `verifyApiToken(token)` - Verify a bearer token
- `verifyApiKey(key)` - Verify an API key
- `generateApiToken(options)` - Generate a new API token
- `BearerTokenStrategy` - Bearer token authentication strategy
- `ApiKeyStrategy` - API key authentication strategy

### Workerd Integration

- `WorkerdManager` - Manage workerd processes
- `createWorkerdConfig(options)` - Create workerd configuration
- `parseCapnpConfig(config)` - Parse Cap'n Proto configuration

### Middleware

- `createRateLimiter(config)` - Create rate limiting middleware
- `createContentTypeValidator()` - Validate request content types
- `createJsonBodyValidator()` - Validate JSON request bodies
- `createRequestIdMiddleware()` - Add request IDs to requests
- `createAuditMiddleware(config)` - Create audit logging middleware

### Utilities

- `successResponse(data)` - Create a success response
- `errorResponse(error)` - Create an error response
- `getPaginationParams(request)` - Extract pagination parameters
- `paginateResults(results, options)` - Paginate result arrays
- `generateId()` - Generate unique IDs
- `validateScript(script)` - Validate Worker scripts

## Workerd Process Management

```typescript
import { WorkerdManager, createWorkerdConfig } from '@openflare/api';

const manager = new WorkerdManager({
  binaryPath: '/usr/local/bin/workerd',
});

const config = createWorkerdConfig({
  workers: [{
    name: 'my-worker',
    script: './worker.js',
    bindings: {
      MY_DO: { durableObject: 'MyDurableObject' },
    },
  }],
});

const process = await manager.spawn(config);
```

## Authentication Strategies

```typescript
import { createAuthMiddleware, BearerTokenStrategy } from '@openflare/api';

const authMiddleware = createAuthMiddleware({
  strategies: [
    new BearerTokenStrategy({ secret: process.env.JWT_SECRET }),
  ],
  permissionCheck: {
    required: ['workers:read'],
  },
});
```

## Documentation

For full documentation, visit [openflare.dev/docs/api](https://openflare.dev/docs/api).

## License

MIT
