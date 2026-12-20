/** Snapshots of a server's tool catalog, and what changed between two of them. */
import { redactValue } from '@workiq-studio/core';

export interface CatalogTool {
  name: string;
  description?: string;
  inputSchema: unknown;
  annotations?: unknown;
}

export interface CatalogDiff {
  added: string[];
  removed: string[];
  changed: Array<{ name: string; fields: string[] }>;
}

/** Both sides of a comparison go through this, so redaction cannot look like a change. */
export function snapshotTools(tools: readonly CatalogTool[]): CatalogTool[] {
  return redactValue(
    tools.map(({ name, description, inputSchema, annotations }) => ({
      name,
      description,
      inputSchema,
      annotations,
    })),
  );
}

function stable(value: unknown): string {
  return JSON.stringify(value, (_, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
      : entry,
  );
}

const FIELDS = [
  ['description', 'description'],
  ['inputSchema', 'arguments'],
  ['annotations', 'safety hints'],
] as const;

export function diffCatalogs(
  before: readonly CatalogTool[],
  after: readonly CatalogTool[],
): CatalogDiff {
  const old = new Map(before.map((tool) => [tool.name, tool]));
  const now = new Set(after.map((tool) => tool.name));
  return {
    added: after.filter((tool) => !old.has(tool.name)).map((tool) => tool.name),
    removed: before.filter((tool) => !now.has(tool.name)).map((tool) => tool.name),
    changed: after.flatMap((tool) => {
      const previous = old.get(tool.name);
      if (!previous) return [];
      const fields = FIELDS.filter(([key]) => stable(previous[key]) !== stable(tool[key])).map(
        ([, label]) => label,
      );
      return fields.length ? [{ name: tool.name, fields }] : [];
    }),
  };
}

const required = (tool: CatalogTool) =>
  [...((tool.inputSchema as { required?: string[] } | undefined)?.required ?? [])]
    .sort()
    .join(', ') || 'none';

/** Names and required arguments only: wording differs between any two sources. */
export function compareWithDocumented(
  documented: readonly CatalogTool[],
  live: readonly CatalogTool[],
): CatalogDiff {
  const { added, removed } = diffCatalogs(documented, live);
  return {
    added,
    removed,
    changed: live.flatMap((tool) => {
      const expected = documented.find((entry) => entry.name === tool.name);
      if (!expected || required(expected) === required(tool)) return [];
      return [
        {
          name: tool.name,
          fields: [`required arguments: ${required(tool)} (documented: ${required(expected)})`],
        },
      ];
    }),
  };
}
