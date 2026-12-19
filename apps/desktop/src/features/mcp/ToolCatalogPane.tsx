import { useMemo, useState, type ReactNode } from 'react';
import { Input } from '@fluentui/react-components';
import {
  BrainCircuit20Regular,
  DataUsage20Regular,
  Edit16Regular,
  Eye16Regular,
  Search20Regular,
  ShieldTask16Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import type { ToolWithPolicy } from '@/lib/ipc-types';

type ToolCategory = 'copilot' | 'entity' | 'schema' | 'other';

const CATEGORY_META: Record<ToolCategory, { label: string; icon: ReactNode }> = {
  copilot: { label: 'Copilot', icon: <BrainCircuit20Regular /> },
  entity: { label: 'Entity operations', icon: <DataUsage20Regular /> },
  schema: { label: 'Schema discovery', icon: <WindowDevTools20Regular /> },
  other: { label: 'Other tools', icon: <WindowDevTools20Regular /> },
};

const CATEGORY_ORDER: ToolCategory[] = ['copilot', 'entity', 'schema', 'other'];

function toolCategory(name: string): ToolCategory {
  if (['retrieve', 'ask', 'list_agents'].includes(name)) return 'copilot';
  if (
    [
      'fetch',
      'fetch_blob',
      'call_function',
      'create_entity',
      'update_entity',
      'delete_entity',
      'do_action',
    ].includes(name)
  ) {
    return 'entity';
  }
  if (['get_schema', 'search_paths'].includes(name)) return 'schema';
  return 'other';
}

function accessLabel(tool: ToolWithPolicy): string {
  if (tool.access === 'read') return 'Read-only tool';
  if (tool.access === 'write') return 'Write-like tool: approval required';
  return 'Unclassified: review required';
}

function accessShortLabel(tool: ToolWithPolicy): string {
  if (tool.access === 'read') return 'Read-only';
  if (tool.access === 'write') return 'Write-like';
  return 'Review';
}

function AccessIcon({ access }: { access: ToolWithPolicy['access'] }) {
  if (access === 'read') return <Eye16Regular aria-hidden="true" />;
  if (access === 'write') return <Edit16Regular aria-hidden="true" />;
  return <ShieldTask16Regular aria-hidden="true" />;
}

export function ToolCatalogPane({
  tools,
  selectedName,
  onSelect,
  synthetic,
}: {
  tools: ToolWithPolicy[];
  selectedName: string | null;
  onSelect: (name: string) => void;
  synthetic: boolean;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tools;
    return tools.filter((tool) =>
      `${tool.name} ${tool.title ?? ''} ${tool.description ?? ''}`.toLowerCase().includes(needle),
    );
  }, [query, tools]);

  const grouped = useMemo(() => {
    const map = new Map<ToolCategory, ToolWithPolicy[]>();
    for (const tool of filtered) {
      const category = toolCategory(tool.name);
      const bucket = map.get(category) ?? [];
      bucket.push(tool);
      map.set(category, bucket);
    }
    for (const bucket of map.values()) bucket.sort((a, b) => a.name.localeCompare(b.name));
    return CATEGORY_ORDER.flatMap((category) =>
      map.has(category) ? [{ category, tools: map.get(category)! }] : [],
    );
  }, [filtered]);

  return (
    <div className="pane">
      <div className="pane-header">
        <div className="pane-title">
          <span>Tool catalog</span>
          <span className="count-pill" aria-label={`${tools.length} tools`}>
            {tools.length}
          </span>
        </div>
      </div>
      <div className="catalog-search">
        <Input
          value={query}
          onChange={(_, data) => setQuery(data.value)}
          contentBefore={<Search20Regular aria-hidden="true" />}
          placeholder="Filter tools…"
          aria-label="Filter tools"
          spellCheck={false}
        />
      </div>
      <div className="pane-body tool-catalog" data-testid="tool-catalog">
        {tools.length === 0 ? (
          <div className="pane-empty">
            <strong>No tools discovered.</strong>
            <p>
              This server did not advertise any MCP tools. Check its capabilities and reconnect.
            </p>
          </div>
        ) : grouped.length === 0 ? (
          <div className="pane-empty">
            <strong>No matching tools.</strong>
            <p>
              No tool name, title or description contains “{query}”. Clear the filter to see the
              full catalog.
            </p>
          </div>
        ) : (
          grouped.map(({ category, tools: categoryTools }) => (
            <div className="tool-group" key={category}>
              <div className="tool-group__label">
                <span aria-hidden="true">{CATEGORY_META[category].icon}</span>
                {CATEGORY_META[category].label}
                <span className="tool-group__count">{categoryTools.length}</span>
              </div>
              {categoryTools.map((tool) => {
                const selected = tool.name === selectedName;
                return (
                  <button
                    key={tool.name}
                    type="button"
                    data-tool={tool.name}
                    className={`tool-row${selected ? ' tool-row--selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => onSelect(tool.name)}
                    title={`${tool.name} — ${accessLabel(tool)}`}
                  >
                    <span className="tool-row__main">
                      <span className="tool-row__name">{tool.name}</span>
                      <span className="tool-row__description">
                        {tool.description || 'No description was provided by the server.'}
                      </span>
                    </span>
                    <span
                      className={`tool-access tool-access--${tool.access}`}
                      title={accessLabel(tool)}
                      aria-label={accessLabel(tool)}
                      role="img"
                    >
                      <AccessIcon access={tool.access} />
                      <span>{accessShortLabel(tool)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
      <div className="pane-footnote">
        <span className="catalog-legend">Read-only runs directly · write-like needs approval</span>
        <span className="pane-footnote__tail">
          {synthetic ? 'Synthetic catalog' : 'Server text is untrusted'}
        </span>
      </div>
    </div>
  );
}
