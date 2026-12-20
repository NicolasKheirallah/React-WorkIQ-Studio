import { useEffect, useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { validateJsonSchema, type JsonSchema } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { copyText, downloadText } from '@/lib/download';
import { jsonLeaves, type JsonLeaf } from '@/lib/json-paths';
import { variableProblem } from '@/lib/variables';

export function ElapsedTime() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);
  // Not announced every second; the surrounding status already says a call is waiting.
  return <p aria-hidden="true">{seconds} s elapsed</p>;
}

/** Compares `structuredContent` with what the tool says it returns. */
export function OutputSchemaCheck({
  schema,
  result,
}: {
  schema: JsonSchema | undefined;
  result: Record<string, unknown> | undefined;
}) {
  const content = result?.structuredContent;
  if (!schema || content === undefined) return null;
  const check = validateJsonSchema(schema, content);
  return (
    <div className="untrusted-notice" role="note">
      {check.valid ? (
        <span>Structured content matches the tool’s output schema.</span>
      ) : (
        <>
          <strong>Structured content does not match the tool’s output schema.</strong>
          <ul>
            {check.errors.slice(0, 5).map((error) => (
              <li key={`${error.path}${error.message}`}>
                <code>{error.path}</code> {error.message}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ResultExplorer({ result }: { result: unknown }) {
  const addToast = useAppStore((state) => state.addToast);
  const [query, setQuery] = useState('');
  const { rows, truncated } = jsonLeaves(result, query);
  const settings = useAppStore((state) => state.settings);
  const active = settings.environments.find((entry) => entry.id === settings.activeEnvironmentId);
  const activeName = active?.name;

  /** Chains requests: a value from one response becomes `{{name}}` in the next. */
  const keep = (row: JsonLeaf) => {
    if (!active) return;
    const name = /[A-Za-z][A-Za-z0-9_]*(?=[^A-Za-z]*$)/.exec(row.path)?.[0] ?? 'value';
    // The list shows at most 200 characters, so a longer value would be saved cut off.
    if (row.value.length >= 200) {
      addToast({
        tone: 'warning',
        title: 'Not saved',
        body: 'The value is too long to keep here.',
      });
      return;
    }
    const value = row.value.startsWith('"') ? (JSON.parse(row.value) as string) : row.value;
    const problem = variableProblem(name, value);
    if (problem) {
      addToast({ tone: 'warning', title: 'Not saved', body: problem });
      return;
    }
    useAppStore.getState().updateSettings({
      environments: settings.environments.map((entry) =>
        entry.id === active.id
          ? { ...entry, variables: { ...entry.variables, [name]: value } }
          : entry,
      ),
    });
    addToast({ tone: 'success', title: `Saved {{${name}}} in ${active.name}` });
  };

  const copy = async (path: string) => {
    const ok = await copyText(path);
    addToast({
      tone: ok ? 'success' : 'error',
      title: ok ? `Copied ${path}` : 'Clipboard unavailable',
    });
  };

  return (
    <details>
      <summary>Search fields and copy paths</summary>
      <div className="env-row">
        <Input
          aria-label="Search the response"
          placeholder="Field or value"
          value={query}
          onChange={(_, data) => setQuery(data.value)}
        />
        <Button
          size="small"
          onClick={() => downloadText('workiq-response.json', JSON.stringify(result, null, 2))}
        >
          Download JSON
        </Button>
      </div>
      <p>
        {rows.length} fields{truncated ? ' shown; search to narrow the list' : ''}.
      </p>
      <ul className="leaf-list">
        {rows.map((row) => (
          <li key={row.path}>
            <button type="button" onClick={() => void copy(row.path)} title="Copy path">
              {row.path}
            </button>{' '}
            <code>{row.value}</code>{' '}
            {activeName ? (
              <button
                type="button"
                onClick={() => keep(row)}
                aria-label={`Save ${row.path} as a variable`}
              >
                Save as variable
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
