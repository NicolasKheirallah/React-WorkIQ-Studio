import { Channel, invoke } from '@tauri-apps/api/core';
import type {
  ApiErrorShape,
  AppInfo,
  AuthRequest,
  AuthStatus,
  AzureCliDiscovery,
  CliDetection,
  CopilotRetrievalBatchRequest,
  CopilotRetrievalBatchResult,
  CopilotRetrievalRequest,
  CopilotRetrievalResult,
  CopilotSearchRequest,
  McpCallToolRequest,
  McpCallToolResult,
  McpConnectResult,
  McpHttpConnectRequest,
  McpReadRequest,
  WireFrame,
  A2aSendRequest,
  A2aResponse,
  GraphSendRequest,
  McpStdioConnectRequest,
  StoredDocument,
  WorkIqListenRequest,
  WorkIqListenResult,
} from './ipc-types';
import type { GraphResponse } from './graph-explorer';
import type {
  CopilotChatCreateRequest,
  CopilotChatResult,
  CopilotChatStreamResult,
  CopilotChatTurnRequest,
} from './chat';
import type {
  WorkIqRestCreateRequest,
  WorkIqRestResult,
  WorkIqRestStreamResult,
  WorkIqRestTurnRequest,
} from './workiq-rest';

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.__TAURI_INTERNALS__ === 'object' &&
    window.__TAURI_INTERNALS__ !== null
  );
}

export const DESKTOP_REQUIRED_MESSAGE =
  'This action needs the Work IQ Studio desktop app (Tauri runtime). The browser build is an offline demo.';

export function toApiError(error: unknown): ApiErrorShape {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const record = error as Record<string, unknown>;
    if (typeof record.code === 'string' && typeof record.message === 'string') {
      return {
        code: record.code,
        message: record.message,
        retryable: typeof record.retryable === 'boolean' ? record.retryable : undefined,
        details: record.details,
      };
    }
  }
  if (error instanceof Error) {
    return { code: 'unexpected_error', message: error.message };
  }
  if (typeof error === 'string') {
    return { code: 'unexpected_error', message: error };
  }
  return { code: 'unexpected_error', message: 'An unknown error occurred.' };
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    return Promise.reject({
      code: 'desktop_required',
      message: DESKTOP_REQUIRED_MESSAGE,
    } satisfies ApiErrorShape);
  }
  return invoke<T>(command, args);
}

/**
 * Typed bridge to the Rust backend. Secret material (access tokens, refresh tokens, authorization
 * codes) never crosses this boundary: it is held and refreshed in the Rust process.
 */
export const desktop = {
  appInfo: () => call<AppInfo>('app_info'),
  openExternal: (url: string) => call<void>('open_external', { url }),

  authBegin: (request: AuthRequest) => call<AuthStatus>('auth_begin', { request }),
  authStatus: (request: AuthRequest) => call<AuthStatus>('auth_status', { request }),
  authClaims: (request: AuthRequest) => call<Record<string, unknown>>('auth_claims', { request }),
  authSignOut: (profileId: string) => call<boolean>('auth_sign_out', { profileId }),
  authCancel: (profileId: string) => call<boolean>('auth_cancel', { profileId }),
  detectCli: () => call<CliDetection>('detect_cli'),
  detectAzureCli: () => call<AzureCliDiscovery>('detect_azure_cli'),

  documentsPut: <T>(collection: string, id: string, document: T) =>
    call<StoredDocument<T>>('documents_put', { collection, id, document }),
  documentsList: <T>(collection: string, limit?: number, offset?: number) =>
    call<StoredDocument<T>[]>('documents_list', { collection, limit, offset }),
  documentsGet: <T>(collection: string, id: string) =>
    call<StoredDocument<T> | null>('documents_get', { collection, id }),
  documentsDelete: (collection: string, id: string) =>
    call<boolean>('documents_delete', { collection, id }),
  documentsClear: (collection: string) => call<number>('documents_clear', { collection }),
  documentsPrune: (collection: string, keep: number) =>
    call<number>('documents_prune', { collection, keep }),
  documentsQuarantined: () => call<number>('documents_quarantined'),

  mcpHttpConnect: (request: McpHttpConnectRequest) =>
    call<McpConnectResult>('mcp_http_connect', { request }),
  mcpStdioConnect: (request: McpStdioConnectRequest) =>
    call<McpConnectResult>('mcp_stdio_connect', { request }),
  policyGetReadOnly: () => call<boolean>('policy_get_read_only'),
  policySetReadOnly: (enabled: boolean) => call<boolean>('policy_set_read_only', { enabled }),
  mcpCallTool: (request: McpCallToolRequest) =>
    call<McpCallToolResult>('mcp_call_tool', { request }),
  fetchMetadata: (url: string, auth?: AuthRequest) =>
    call<string>('fetch_metadata', { url, auth: auth ?? null }),
  a2aSend: (request: A2aSendRequest, onEvent: (event: unknown) => void) => {
    const channel = new Channel<unknown>();
    channel.onmessage = onEvent;
    return call<A2aResponse>('a2a_send', { request, onEvent: channel });
  },
  graphRequest: (request: GraphSendRequest) => call<GraphResponse>('graph_request', { request }),
  mcpRead: (request: McpReadRequest) => call<unknown>('mcp_read', { request }),
  mcpWire: (sessionId: string) => call<WireFrame[]>('mcp_wire', { sessionId }),
  mcpCancelCall: (sessionId: string, requestId: string) =>
    call<boolean>('mcp_cancel_call', { sessionId, requestId }),
  mcpDisconnect: (sessionId: string) => call<boolean>('mcp_disconnect', { sessionId }),
  copilotRetrievalRun: (request: CopilotRetrievalRequest) =>
    call<CopilotRetrievalResult>('copilot_retrieval_run', { request }),
  copilotRetrievalBatchRun: (request: CopilotRetrievalBatchRequest) =>
    call<CopilotRetrievalBatchResult>('copilot_retrieval_batch_run', { request }),
  copilotSearchRun: (request: CopilotSearchRequest) =>
    call<CopilotRetrievalResult>('copilot_search_run', { request }),
  copilotChatCreate: (request: CopilotChatCreateRequest) =>
    call<CopilotChatResult>('copilot_chat_create', { request }),
  copilotChatTurn: (request: CopilotChatTurnRequest) =>
    call<CopilotChatResult>('copilot_chat_turn', { request }),
  copilotChatTurnStream: (
    request: CopilotChatTurnRequest,
    onSnapshot: (snapshot: unknown) => void = () => undefined,
  ) => {
    const channel = new Channel<unknown>();
    channel.onmessage = onSnapshot;
    return call<CopilotChatStreamResult>('copilot_chat_turn_stream', { request, onEvent: channel });
  },
  workiqRestCreate: (request: WorkIqRestCreateRequest) =>
    call<WorkIqRestResult>('workiq_rest_create', { request }),
  workiqRestTurn: (request: WorkIqRestTurnRequest) =>
    call<WorkIqRestResult>('workiq_rest_turn', { request }),
  workiqRestTurnStream: (
    request: WorkIqRestTurnRequest,
    onSnapshot: (snapshot: unknown) => void = () => undefined,
  ) => {
    const channel = new Channel<unknown>();
    channel.onmessage = onSnapshot;
    return call<WorkIqRestStreamResult>('workiq_rest_turn_stream', { request, onEvent: channel });
  },
  workiqListenStream: (
    request: WorkIqListenRequest,
    onEvent: (event: unknown) => void = () => undefined,
  ) => {
    const channel = new Channel<unknown>();
    channel.onmessage = onEvent;
    return call<WorkIqListenResult>('workiq_listen_stream', { request, onEvent: channel });
  },
};

export function openExternalUrl(url: string): void {
  if (!/^https:\/\//i.test(url)) return;
  if (isTauriRuntime()) {
    void desktop.openExternal(url).catch(() => undefined);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
