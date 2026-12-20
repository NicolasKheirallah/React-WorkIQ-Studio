/** Read-only analysis of stored traces: comparison, latency and OpenTelemetry export. */
import type { TraceRecord } from './trace';
import { readAnswer } from './compare';

const MAX_PATHS = 100;

function differingPaths(a: unknown, b: unknown, path: string, out: string[]): void {
  if (out.length >= MAX_PATHS || Object.is(a, b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      differingPaths(left[key], right[key], `${path}.${key}`, out);
    }
    return;
  }
  out.push(path);
}

export function compareTraces(a: TraceRecord, b: TraceRecord) {
  const paths: string[] = [];
  differingPaths(a.request.arguments, b.request.arguments, 'request.arguments', paths);
  differingPaths(a.policy, b.policy, 'policy', paths);
  differingPaths(a.response.status, b.response.status, 'response.status', paths);
  differingPaths(a.response.result, b.response.result, 'response.result', paths);
  return { durationDeltaMs: b.response.durationMs - a.response.durationMs, paths };
}

const percentile = (sorted: number[], fraction: number) =>
  sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)]!;

export function latencyStats(traces: readonly TraceRecord[]) {
  const groups = new Map<string, number[]>();
  for (const trace of traces) {
    const name = trace.toolName ?? trace.operation;
    groups.set(name, [...(groups.get(name) ?? []), trace.response.durationMs]);
  }
  return [...groups]
    .map(([name, values]) => {
      const sorted = [...values].sort((x, y) => x - y);
      return {
        name,
        count: sorted.length,
        p50: percentile(sorted, 0.5),
        p95: percentile(sorted, 0.95),
      };
    })
    .sort((x, y) => y.p95 - x.p95);
}

/** A stable hex id from any string; OTLP needs fixed widths, not cryptographic strength. */
function hex(text: string, length: number): string {
  let out = '';
  for (let seed = 0; out.length < length; seed += 1) {
    let hash = 0x811c9dc5 ^ seed;
    for (let i = 0; i < text.length; i += 1) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    out += hash.toString(16).padStart(8, '0');
  }
  return out.slice(0, length);
}

/** OTLP/JSON with timings and names only: arguments and results are never included. */
export function toOtlp(traces: readonly TraceRecord[]) {
  const nanos = (ms: number) => `${BigInt(Math.round(ms)) * 1_000_000n}`;
  const attribute = (key: string, value: string) => ({ key, value: { stringValue: value } });
  return {
    resourceSpans: [
      {
        resource: { attributes: [attribute('service.name', 'workiq-studio')] },
        scopeSpans: [
          {
            scope: { name: 'workiq-studio' },
            spans: traces.map((trace) => {
              const end = Date.parse(trace.timestamp);
              return {
                traceId: hex(trace.correlationId, 32),
                spanId: hex(trace.id, 16),
                name: `${trace.operation}${trace.toolName ? ` ${trace.toolName}` : ''}`,
                kind: 3,
                startTimeUnixNano: nanos(end - trace.response.durationMs),
                endTimeUnixNano: nanos(end),
                attributes: [
                  attribute('rpc.method', trace.operation),
                  ...(trace.toolName ? [attribute('gen_ai.tool.name', trace.toolName)] : []),
                ],
                status: { code: trace.response.ok ? 1 : 2 },
              };
            }),
          },
        ],
      },
    ],
  };
}

export type TraceOrder = 'newest' | 'oldest' | 'slowest' | 'fastest';

export function sortTraces(traces: readonly TraceRecord[], order: TraceOrder): TraceRecord[] {
  const by: Record<TraceOrder, (a: TraceRecord, b: TraceRecord) => number> = {
    newest: (a, b) => b.timestamp.localeCompare(a.timestamp),
    oldest: (a, b) => a.timestamp.localeCompare(b.timestamp),
    slowest: (a, b) => b.response.durationMs - a.response.durationMs,
    fastest: (a, b) => a.response.durationMs - b.response.durationMs,
  };
  return [...traces].sort(by[order]);
}

/** Source links found in stored responses, with the tools that returned each one. */
export function citedSources(traces: readonly TraceRecord[]) {
  const sources = new Map<string, { calls: number; tools: Set<string> }>();
  for (const trace of traces) {
    for (const url of readAnswer(trace.response.result).urls) {
      const source = sources.get(url) ?? { calls: 0, tools: new Set<string>() };
      source.calls += 1;
      source.tools.add(trace.toolName ?? trace.operation);
      sources.set(url, source);
    }
  }
  return [...sources]
    .map(([url, source]) => ({ url, calls: source.calls, tools: [...source.tools].sort() }))
    .sort((a, b) => b.calls - a.calls || a.url.localeCompare(b.url));
}
