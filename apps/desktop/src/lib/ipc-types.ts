import type { JsonSchema, ToolAccess } from '@workiq-studio/core';

export interface AuthRequest {
  profileId: string;
  clientId: string;
  tenant: string;
  scopes: string[];
}

export interface AuthAccount {
  displayName?: string;
  username?: string;
  tenantId?: string;
  objectId?: string;
}

export type AuthState = 'authenticated' | 'signedOut' | 'error';

export interface AuthStatus {
  state: AuthState;
  account?: AuthAccount;
  scopes: string[];
  audience?: string;
  expiresAt?: number;
  issuedAt?: number;
  hasRefreshToken: boolean;
  message?: string;
}

export interface CliDetection {
  found: boolean;
  executable?: string;
  version?: string;
  message?: string;
  installHint: string;
}

export interface AzureCliDiscovery {
  found: boolean;
  tenant?: string;
  tenantId?: string;
  user?: string;
  appId?: string;
  appName?: string;
  message?: string;
}

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: JsonSchema;
  outputSchema?: JsonSchema;
  annotations?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface McpServerInfo {
  name?: string;
  version?: string;
  title?: string;
  [key: string]: unknown;
}

export interface McpConnectResult {
  sessionId: string;
  transport: 'http' | 'stdio';
  protocolVersion: string;
  era: 'modern' | 'legacy';
  server: McpServerInfo;
  capabilities: unknown;
  instructions?: string;
  tools: McpTool[];
  warnings: string[];
  connectedAt: string;
}

export interface McpCallToolRequest {
  sessionId: string;
  requestId: string;
  name: string;
  arguments: Record<string, unknown>;
  timeoutMs?: number;
  /** The answers to an `input_required` result, sent with the same call again. */
  resume?: McpResume;
}

export interface McpResume {
  inputResponses: Record<string, unknown>;
  requestState?: unknown;
  /** Set when the question came from a task, so the answers update it. */
  taskId?: string;
}

export interface McpReadRequest {
  sessionId: string;
  method: string;
  params: Record<string, unknown>;
}

export interface WireFrame {
  atMs: number;
  direction: 'out' | 'in' | 'http';
  message: unknown;
}

export interface McpCallToolResult {
  requestId: string;
  durationMs: number;
  result: Record<string, unknown>;
  isError: boolean;
}

export interface McpHttpConnectRequest {
  endpoint: string;
  auth?: AuthRequest;
  requiredScopes?: string[];
}

export interface McpStdioConnectRequest {
  command: string;
  args: string[];
}

export interface StoredDocument<T = unknown> {
  collection: string;
  id: string;
  document: T;
  createdAt: number;
  updatedAt: number;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  architecture: string;
  localFirst: boolean;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  retryable?: boolean;
  details?: unknown;
}

/** Client-side view of a tool plus the policy decision derived from its untrusted definition. */
export interface ToolWithPolicy extends McpTool {
  access: ToolAccess;
  requiresApproval: boolean;
  signals: string[];
}

export type InvocationState =
  'idle' | 'validating' | 'awaiting-approval' | 'running' | 'done' | 'error' | 'cancelled';

export interface SavedRequest {
  id: string;
  name: string;
  createdAt: string;
  toolName: string;
  transportKind: 'demo' | 'http' | 'stdio';
  endpoint?: string;
  command?: string;
  args?: string[];
  arguments: Record<string, unknown>;
  notes?: string;
  folder?: string;
  tags?: string[];
  favorite?: boolean;
  /** Checks for the collection runner, one per line. */
  assertions?: string[];
}

export type RetrievalDataSource =
  'sharePoint' | 'oneDriveBusiness' | 'externalItem' | 'sharePointEmbedded';
export type GraphApiVersion = 'v1.0' | 'beta';

/** One retrieval body. Shared by a single request and each item in a Graph `$batch`. */
export interface CopilotRetrievalPayload {
  queryString: string;
  dataSource: RetrievalDataSource;
  connectionIds?: string[];
  containerTypeId?: string;
  filterExpression?: string;
  resourceMetadata?: string[];
  maximumNumberOfResults?: number;
}

/** Request sent to POST /beta/copilot/search (preview). */
export interface CopilotSearchRequest {
  auth: AuthRequest;
  query: string;
  pageSize?: number;
  filterExpression?: string;
  resourceMetadataNames?: string[];
}

/** Request sent to a fixed Microsoft Graph Copilot Retrieval endpoint via Rust. */
export interface CopilotRetrievalRequest extends CopilotRetrievalPayload {
  auth: AuthRequest;
  /** Omitted means v1.0. Beta is a preview surface. */
  apiVersion?: GraphApiVersion;
  /** Beta only. Requests per-hit thumbnails and extract page numbers. */
  includeThumbnails?: boolean;
}

export interface CopilotRetrievalBatchRequest {
  auth: AuthRequest;
  apiVersion?: GraphApiVersion;
  includeThumbnails?: boolean;
  requests: CopilotRetrievalPayload[];
}

/**
 * Backend envelope for a Graph retrieval response. `result` is the parsed Graph JSON;
 * the known retrieval shape is `{ retrievalHits: [...] }` but unknown fields are kept
 * for Raw JSON inspection and future Graph capabilities.
 */
export interface CopilotRetrievalResult {
  result: Record<string, unknown>;
  durationMs: number;
  status: number;
}

export interface CopilotRetrievalBatchItemResult {
  id: string;
  status: number;
  body: unknown;
  requestId?: string;
}

export interface CopilotRetrievalBatchResult {
  responses: CopilotRetrievalBatchItemResult[];
  durationMs: number;
  status: number;
}

export interface A2aSendRequest {
  url: string;
  version: '1.0' | '0.3';
  method: string;
  params: Record<string, unknown>;
  auth?: AuthRequest;
}

export interface A2aResponse {
  status: number;
  events: unknown[];
  headers: Record<string, string>;
  durationMs: number;
}

export interface WorkIqListenRequest {
  auth: AuthRequest;
  streamUrl: string;
  maxEvents?: number;
}

export interface WorkIqListenResult {
  status: number;
  eventCount: number;
  durationMs: number;
}

export interface GraphSendRequest {
  auth: AuthRequest;
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}
