/** Search over what is stored locally, for the command palette. */
import { formatDateTime } from './format';

export interface LibraryHit {
  id: string;
  group: 'Saved requests' | 'Past calls' | 'Tools';
  label: string;
  hint: string;
  /** Route focus that loads the item into the MCP Playground; empty for a tool. */
  focus: string;
}

const PER_GROUP = 6;

export function searchLibrary(
  query: string,
  saved: ReadonlyArray<{
    id: string;
    name: string;
    toolName: string;
    arguments: unknown;
  }>,
  traces: ReadonlyArray<{
    id: string;
    toolName?: string;
    timestamp: string;
    request: { arguments?: unknown };
    response: { ok: boolean };
  }>,
  tools: ReadonlyArray<{ name: string }>,
): LibraryHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const has = (...parts: unknown[]) =>
    parts.some((part) => (JSON.stringify(part) ?? '').toLowerCase().includes(needle));

  return [
    ...saved
      .filter((entry) => has(entry.name, entry.toolName, entry.arguments))
      .slice(0, PER_GROUP)
      .map((entry) => ({
        id: `saved-${entry.id}`,
        group: 'Saved requests' as const,
        label: entry.name,
        hint: entry.toolName,
        focus: `request:${entry.id}`,
      })),
    ...traces
      .filter((trace) => trace.toolName && has(trace.toolName, trace.request.arguments))
      .slice(0, PER_GROUP)
      .map((trace) => ({
        id: `past-${trace.id}`,
        group: 'Past calls' as const,
        label: trace.toolName!,
        hint: `${formatDateTime(trace.timestamp)} · ${trace.response.ok ? 'succeeded' : 'failed'}`,
        focus: `trace:${trace.id}`,
      })),
    ...tools
      .filter((tool) => has(tool.name))
      .slice(0, PER_GROUP)
      .map((tool) => ({
        id: `tool-${tool.name}`,
        group: 'Tools' as const,
        label: tool.name,
        hint: 'Connected server',
        focus: '',
      })),
  ];
}
