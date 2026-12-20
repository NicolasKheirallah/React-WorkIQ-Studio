/**
 * Saved tool calls as a Postman v2.1 collection or a .http file, and back. Only JSON-RPC
 * `tools/call` bodies are read on the way in; headers and addresses in the file are ignored.
 */
import { newId } from '@workiq-studio/core';
import { WORKIQ_MCP_ENDPOINT } from './connection-test';
import type { SavedRequest } from './ipc-types';

const SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const HEADERS = [
  ['Authorization', 'Bearer {{mcp_token}}'],
  ['Content-Type', 'application/json'],
  ['Accept', 'application/json, text/event-stream'],
] as const;

const body = (request: SavedRequest) =>
  JSON.stringify(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: request.toolName, arguments: request.arguments },
    },
    null,
    2,
  );

export function toPostman(requests: readonly SavedRequest[]): string {
  return JSON.stringify(
    {
      info: {
        name: 'WorkIQ Studio',
        description: 'MCP tool calls. A server may need an initialize request first.',
        schema: SCHEMA,
      },
      variable: [
        { key: 'mcp_url', value: WORKIQ_MCP_ENDPOINT },
        { key: 'mcp_token', value: '' },
      ],
      item: requests.map((request) => ({
        name: request.name,
        request: {
          method: 'POST',
          header: HEADERS.map(([key, value]) => ({ key, value })),
          body: { mode: 'raw', raw: body(request) },
          url: '{{mcp_url}}',
        },
      })),
    },
    null,
    2,
  );
}

export function toHttpFile(requests: readonly SavedRequest[]): string {
  return requests
    .map((request) =>
      [
        `### ${request.name.replaceAll('\n', ' ')}`,
        'POST {{mcp_url}}',
        ...HEADERS.map(([key, value]) => `${key}: ${value}`),
        '',
        body(request),
        '',
      ].join('\n'),
    )
    .join('\n');
}

function toRequest(raw: string, name: string, folder?: string): SavedRequest | null {
  try {
    const message = JSON.parse(raw) as {
      method?: string;
      params?: { name?: unknown; arguments?: unknown };
    };
    const args = message.params?.arguments ?? {};
    if (message.method !== 'tools/call' || typeof message.params?.name !== 'string') return null;
    if (typeof args !== 'object' || Array.isArray(args)) return null;
    return {
      id: newId('request'),
      name: name || message.params.name,
      createdAt: new Date().toISOString(),
      toolName: message.params.name,
      transportKind: 'http',
      arguments: args as Record<string, unknown>,
      ...(folder ? { folder } : {}),
    };
  } catch {
    return null;
  }
}

interface Item {
  name?: string;
  item?: Item[];
  request?: { body?: { raw?: string } };
}

export function isPostman(value: unknown): boolean {
  const schema = (value as { info?: { schema?: unknown } } | null)?.info?.schema;
  return typeof schema === 'string' && schema.includes('getpostman.com');
}

export function fromPostman(value: unknown): { requests: SavedRequest[]; skipped: number } {
  const requests: SavedRequest[] = [];
  let skipped = 0;
  const walk = (items: Item[], folder: string | undefined, depth: number) => {
    for (const item of items) {
      if (Array.isArray(item?.item)) {
        if (depth < 10) walk(item.item, item.name, depth + 1);
        continue;
      }
      const request = toRequest(item?.request?.body?.raw ?? '', item?.name ?? '', folder);
      if (request) requests.push(request);
      else skipped += 1;
    }
  };
  walk((value as Item)?.item ?? [], undefined, 0);
  return { requests, skipped };
}

export function fromHttpFile(text: string): { requests: SavedRequest[]; skipped: number } {
  const requests: SavedRequest[] = [];
  let skipped = 0;
  for (const block of text.replaceAll('\r\n', '\n').split(/^###/m)) {
    if (!block.trim()) continue;
    const name = block.split('\n', 1)[0]!.trim();
    // The body follows the first blank line after the request line and headers.
    const raw = /\n\s*\n(\{[\s\S]*\})/.exec(block)?.[1] ?? '';
    const request = toRequest(raw, name);
    if (request) requests.push(request);
    else skipped += 1;
  }
  return { requests, skipped };
}
