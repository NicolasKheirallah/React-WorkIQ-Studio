import { useState } from 'react';
import { Button, Checkbox, Spinner } from '@fluentui/react-components';
import { activeVariables, useAppStore } from '@/app/store';
import { session } from '@/features/mcp/session-store';
import { compareRuns, parseDataRows, runPasses, runReport, type RunRow } from '@/lib/assertions';
import { DEMO_TOOLS, invokeDemoTool } from '@/lib/demo';
import { downloadText } from '@/lib/download';
import { desktop, isTauriRuntime } from '@/lib/ipc';
import type { SavedRequest } from '@/lib/ipc-types';

/** The last results kept for comparison, for as long as the app is open. */
let baseline: RunRow[] = [];

async function demoCall(name: string, args: Record<string, unknown>) {
  const started = performance.now();
  const result = await invokeDemoTool(name, args);
  return {
    result,
    isError: (result as { isError?: boolean }).isError === true,
    durationMs: performance.now() - started,
  };
}

export function CollectionRunner({ requests }: { requests: readonly SavedRequest[] }) {
  const settings = useAppStore((state) => state.settings);
  const [rows, setRows] = useState<RunRow[]>([]);
  const [changes, setChanges] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [stopOnFailure, setStopOnFailure] = useState(false);
  const [dataText, setDataText] = useState('');
  const [problem, setProblem] = useState('');
  const saved = session.saved?.connection;
  const live = saved && !saved.synthetic && saved.sessionId ? saved : null;
  const demo =
    !live &&
    (saved?.synthetic === true || !isTauriRuntime() || settings.lastMcpTransport.kind === 'demo');

  const run = async () => {
    let data: Array<Record<string, string>>;
    try {
      data = parseDataRows(dataText);
    } catch (error) {
      setProblem(`Data rows: ${(error as Error).message}`);
      return;
    }
    setProblem('');
    setBusy(true);
    const next = await runPasses(
      requests,
      live ? live.tools : DEMO_TOOLS,
      live
        ? (name, args) =>
            desktop.mcpCallTool({
              sessionId: live.sessionId!,
              requestId: `run-${Date.now()}`,
              name,
              arguments: args,
              timeoutMs: 30_000,
            })
        : demoCall,
      { stopOnFailure, data, variables: activeVariables(settings) },
    );
    setChanges(compareRuns(baseline, next));
    baseline = next;
    setRows(next);
    setBusy(false);
  };

  if (requests.length === 0) return null;
  return (
    <section className="collection-runner" aria-label="Run collection">
      <div className="env-row">
        <Button onClick={() => void run()} disabled={busy || (!live && !demo)}>
          Run {requests.length} shown
        </Button>
        <Checkbox
          label="Stop at the first failure"
          checked={stopOnFailure}
          onChange={(_, data) => setStopOnFailure(data.checked === true)}
        />
        <span className="field-help">
          {live
            ? `Against ${live.label}. Write tools are skipped.`
            : demo
              ? 'Against the offline demo. Write tools are skipped.'
              : 'Connect in the MCP Playground first.'}
        </span>
        {rows.length > 0 ? (
          <Button
            size="small"
            appearance="subtle"
            onClick={() => downloadText('workiq-run.md', runReport(rows), 'text/markdown')}
          >
            Download report
          </Button>
        ) : null}
      </div>
      <details>
        <summary>Run once per data row</summary>
        <p className="field-help">
          A JSON array of objects. Each object’s values fill the matching {'{{name}}'} placeholders.
        </p>
        <textarea
          className="data-rows"
          aria-label="Data rows (JSON)"
          rows={4}
          placeholder='[{"team": "Alpha"}, {"team": "Beta"}]'
          value={dataText}
          onChange={(event) => setDataText(event.target.value)}
        />
      </details>
      <div aria-live="polite">
        {problem ? <p>{problem}</p> : null}
        {busy ? <Spinner size="tiny" label="Running…" /> : null}
        {changes.length > 0 ? <p>Changed since the last run: {changes.join('; ')}</p> : null}
        {rows.length > 0 ? (
          <table className="check-table">
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Result</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.state}</td>
                  <td>{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </section>
  );
}
