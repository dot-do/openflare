// @openflare/api - Type definitions

import type { Hono, MiddlewareHandler, Context } from 'hono';

// ========================================
// API Response Types (Cloudflare-compatible)
// ========================================

export interface ApiError {
  code: number;
  message: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  errors: ApiError[];
  messages: string[];
  result: T;
  result_info?: PaginationInfo;
}

export interface PaginationInfo {
  page: number;
  per_page: number;
  total_count: number;
  total_pages: number;
  cursor?: string;
}

// ========================================
// API Server Types
// ========================================

export interface Logger {
  error: (err: Error) => void;
  info?: (msg: string) => void;
  debug?: (msg: string) => void;
}

export interface RateLimitConfig {
  perToken?: {
    requestsPerMinute: number;
  };
}

export interface AuditConfig {
  enabled: boolean;
  onEvent?: (event: AuditEvent) => void;
}

export interface AuditEvent {
  type: string;
  action: string;
  tokenId?: string;
  timestamp: string;
  success?: boolean;
  error?: string;
}

export interface StoresConfig {
  workerStore?: WorkerStore;
  doStore?: DOStore;
  tokenStore?: TokenStore;
}

export interface ApiConfig {
  basePath: string;
  enableCors?: boolean;
  corsOrigins?: string[];
  rateLimitPerMinute?: number;
  onError?: () => void;
  logger?: Logger;
  auth?: AuthConfig;
  rateLimit?: RateLimitConfig;
  audit?: AuditConfig;
  stores?: StoresConfig;
}

export interface ApiServer {
  app: Hono;
  fetch: (request: Request) => Promise<Response>;
  use: (middleware: MiddlewareHandler) => void;
  middleware: MiddlewareHandler[];
}

// ========================================
// Worker Types
// ========================================

export interface WorkerScript {
  id: string;
  etag: string;
  handlers: string[];
  modified_on: string;
  created_on: string;
  script?: string;
  modules?: WorkerModule[];
  metadata?: WorkerMetadata;
  settings?: WorkerSettings;
  secrets?: WorkerSecret[];
  versions?: WorkerVersion[];
  schedules?: CronSchedule[];
  tails?: TailSession[];
}

export interface WorkerModule {
  name: string;
  content: string;
  type: string;
}

export interface WorkerMetadata {
  main_module: string;
  compatibility_date?: string;
  compatibility_flags?: string[];
  bindings?: WorkerBinding[];
}

export interface WorkerBinding {
  type: string;
  name: string;
  text?: string;
  namespace_id?: string;
  class_name?: string;
  [key: string]: unknown;
}

export interface WorkerSettings {
  bindings: WorkerBinding[];
  compatibility_date: string;
  compatibility_flags: string[];
}

export interface WorkerSecret {
  name: string;
  type: 'secret_text';
}

export interface WorkerVersion {
  id: string;
  number: number;
  created_on: string;
}

export interface CronSchedule {
  cron: string;
  created_on?: string;
}

export interface TailSession {
  id: string;
  url: string;
  expires_at: string;
}

// ========================================
// Durable Object Types
// ========================================

export interface DONamespace {
  id: string;
  name: string;
  class: string;
  script: string;
  hasActiveObjects?: boolean;
}

export interface DOObject {
  id: string;
  hasStoredData: boolean;
}

export interface DOAlarm {
  scheduledTime: string | null;
}

export interface DOWebSocket {
  id: string;
  state: 'hibernated' | 'active';
}

export interface DOMigration {
  id: string;
  tag: string;
  status: string;
  old_class?: string;
  new_class?: string;
  new_classes?: string[];
  renamed_classes?: Array<{ from: string; to: string }>;
  deleted_classes?: string[];
}

export interface DOAnalytics {
  objectCount: number;
  storageBytes: number;
  requestsPerDay: number;
  timeseries?: Array<{
    timestamp: string;
    requests: number;
    storageBytes: number;
  }>;
}

// ========================================
// Authentication Types
// ========================================

export interface AuthConfig {
  enabled: boolean;
  tokenStore?: 'memory' | 'external';
  verifyToken?: (token: string) => Promise<ApiToken | null>;
  publicPaths?: string[];
}

export interface ApiToken {
  id: string;
  name: string;
  userId: string;
  accountIds: string[];
  permissions: Permission[];
  status: 'active' | 'disabled' | 'expired';
  createdOn: string;
  expiresOn?: string;
  condition?: TokenCondition;
  value?: string; // Only returned on creation
}

export interface TokenCondition {
  request_ip?: {
    in?: string[];
    not_in?: string[];
  };
}

export interface ApiKey {
  valid: boolean;
  userId: string;
  email: string;
}

export type Permission = string;

export interface PermissionGroup {
  id: string;
  name: string;
  scopes: string[];
}

export interface TokenPolicy {
  effect: 'allow' | 'deny';
  resources: Record<string, string>;
  permission_groups: Array<{ id: string }>;
}

export interface CreateTokenRequest {
  name: string;
  policies: TokenPolicy[];
  expires_on?: string;
  condition?: TokenCondition;
}

// ========================================
// Workerd Types
// ========================================

export interface WorkerdManagerOptions {
  binaryPath?: string;
  socketDir?: string;
}

export interface WorkerdConfig {
  workers: WorkerdWorkerConfig[];
  socket?: SocketConfig;
  entrypoint?: string;
  limits?: ResourceLimits;
}

export interface WorkerdWorkerConfig {
  name: string;
  script: string;
  compatibilityDate?: string;
  compatibilityFlags?: string[];
  bindings?: WorkerdBinding[];
  durableObjects?: DurableObjectConfig[];
}

export interface SocketConfig {
  address?: string;
  port?: number;
  unix?: string;
}

export interface ResourceLimits {
  cpuMs?: number;
  memoryMb?: number;
}

export interface WorkerdBinding {
  type: 'text' | 'json' | 'durableObjectNamespace' | 'service' | 'external';
  name: string;
  value?: unknown;
  className?: string;
  service?: string;
  address?: string;
  https?: boolean;
}

export interface DurableObjectConfig {
  className: string;
  uniqueKey: string;
}

export interface WorkerdProcess {
  id: string;
  status: 'running' | 'stopped' | 'error';
  port?: number;
  config: WorkerdConfig;
}

export interface ParsedCapnpConfig {
  services: Array<{
    name: string;
    worker?: string;
  }>;
}

// ========================================
// Store Types
// ========================================

export interface WorkerStore {
  scripts: Map<string, Map<string, WorkerScript>>;
  getScript(accountId: string, scriptName: string): WorkerScript | undefined;
  setScript(accountId: string, script: WorkerScript): void;
  deleteScript(accountId: string, scriptName: string): boolean;
  listScripts(accountId: string): WorkerScript[];
}

export interface DOStore {
  namespaces: Map<string, Map<string, DONamespace>>;
  objects: Map<string, Map<string, DOObject>>;
  storage: Map<string, Map<string, unknown>>;
  alarms: Map<string, DOAlarm>;
  getNamespace(accountId: string, namespaceId: string): DONamespace | undefined;
  setNamespace(accountId: string, namespace: DONamespace): void;
  deleteNamespace(accountId: string, namespaceId: string): boolean;
  listNamespaces(accountId: string): DONamespace[];
}

export interface TokenStore {
  tokens: Map<string, ApiToken>;
  apiKeys: Map<string, { userId: string; email: string }>;
  getToken(tokenValue: string): ApiToken | undefined;
  /** Get token by value without expiration validation (for introspection) */
  getTokenRaw?(tokenValue: string): ApiToken | undefined;
  getTokenById(tokenId: string): ApiToken | undefined;
  setToken(token: ApiToken): void;
  deleteToken(tokenId: string): boolean;
  listTokens(userId: string): ApiToken[];
  verifyApiKey(email: string, key: string): ApiKey | undefined;
}

// ========================================
// Context Extensions
// ========================================

export interface ApiContext {
  requestId: string;
  user?: {
    id: string;
    accountIds: string[];
    permissions: Permission[];
    tokenId?: string;
  };
}

declare module 'hono' {
  interface ContextVariableMap {
    apiContext: ApiContext;
    custom: string;
    requestId: string;
    stores: {
      workerStore: WorkerStore;
      doStore: DOStore;
      tokenStore: TokenStore;
    };
  }
}
