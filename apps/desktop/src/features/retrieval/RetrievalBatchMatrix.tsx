import { useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { Add16Regular, Delete20Regular, Play20Regular } from '@fluentui/react-icons';
import type { ConnectionProfile } from '@/app/store';
import { desktop, toApiError } from '@/lib/ipc';
import type { GraphApiVersion, RetrievalDataSource } from '@/lib/ipc-types';
import {
  DEFAULT_RETRIEVAL_DRAFT,
  MAX_BATCH_REQUESTS,
  readRetrievalHits,
  RETRIEVAL_DATA_SOURCES,
  retrievalPayload,
  runSyntheticRetrieval,
  type RetrievalDraft,
} from '@/lib/retrieval';
import { ensureOidcScopes } from '@/lib/scopes';

interface BatchRowResult {
  id: string;
  query: string;
  dataSource: RetrievalDataSource;
  status: number;
  hitCount: number;
  topScore?: number;
}

export function RetrievalBatchMatrix({
  mode,
  profile,
  apiVersion,
  includeThumbnails,
}: {
  mode: 'demo' | 'live';
  profile: ConnectionProfile | null;
  apiVersion: GraphApiVersion;
  includeThumbnails: boolean;
}) {
  const [rows, setRows] = useState<RetrievalDraft[]>([
    { ...DEFAULT_RETRIEVAL_DRAFT, queryString: 'Contoso launch plan', dataSource: 'sharePoint' },
    {
      ...DEFAULT_RETRIEVAL_DRAFT,
      queryString: 'Q4 budget forecast',
      dataSource: 'oneDriveBusiness',
    },
    {
      ...DEFAULT_RETRIEVAL_DRAFT,
      queryString: 'Design system access ticket',
      dataSource: 'externalItem',
    },
  ]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BatchRowResult[]>([]);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const addRow = () => {
    if (rows.length >= MAX_BATCH_REQUESTS) return;
    setRows((cur) => [...cur, { ...DEFAULT_RETRIEVAL_DRAFT, queryString: '' }]);
  };

  const updateRow = (index: number, patch: Partial<RetrievalDraft>) => {
    setRows((cur) => cur.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((cur) => cur.filter((_, i) => i !== index));
  };

  const runMatrix = async () => {
    if (running) return;
    setError(null);
    setRunning(true);
    try {
      if (mode === 'demo') {
        const started = performance.now();
        const out: BatchRowResult[] = [];
        for (let i = 0; i < rows.length; i += 1) {
          const draft = rows[i]!;
          const res = await runSyntheticRetrieval(draft, { apiVersion, includeThumbnails });
          const parsed = readRetrievalHits(res.result);
          const scores = parsed.hits.flatMap((h) =>
            h.extracts.map((e) => e.relevanceScore).filter((s): s is number => s !== undefined),
          );
          out.push({
            id: String(i + 1),
            query: draft.queryString,
            dataSource: draft.dataSource,
            status: res.status,
            hitCount: parsed.hits.length,
            ...(scores.length > 0 ? { topScore: Math.max(...scores) } : {}),
          });
        }
        setResults(out);
        setDurationMs(Math.round(performance.now() - started));
      } else {
        if (!profile) throw new Error('Select a Graph profile to run a live $batch.');
        const batch = await desktop.copilotRetrievalBatchRun({
          auth: {
            profileId: profile.id,
            clientId: profile.clientId,
            tenant: profile.tenant,
            scopes: ensureOidcScopes(profile.scopes),
          },
          apiVersion,
          includeThumbnails,
          requests: rows.map(retrievalPayload),
        });
        setDurationMs(batch.durationMs);
        setResults(
          batch.responses.map((item, idx) => {
            const parsed = readRetrievalHits(item.body);
            const scores = parsed.hits.flatMap((h) =>
              h.extracts.map((e) => e.relevanceScore).filter((s): s is number => s !== undefined),
            );
            return {
              id: item.id,
              query: rows[idx]?.queryString ?? '',
              dataSource: rows[idx]?.dataSource ?? 'sharePoint',
              status: item.status,
              hitCount: parsed.hits.length,
              ...(scores.length > 0 ? { topScore: Math.max(...scores) } : {}),
            };
          }),
        );
      }
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <details className="evaluation" style={{ marginTop: 16 }}>
      <summary>
        Multi-query Graph $batch matrix ({rows.length} / {MAX_BATCH_REQUESTS} queries)
      </summary>
      <p className="field-help">
        Run up to {MAX_BATCH_REQUESTS} Copilot Retrieval subrequests in a single Graph JSON{' '}
        <code>$batch</code> call (Rust enforces the union of required scopes).
      </p>
      {rows.map((row, idx) => (
        <div className="env-row" key={idx} style={{ marginBottom: 6 }}>
          <Input
            aria-label={`Batch query ${idx + 1}`}
            value={row.queryString}
            onChange={(_, data) => updateRow(idx, { queryString: data.value })}
            placeholder="Query string"
            style={{ flex: 1, minWidth: 200 }}
          />
          <select
            aria-label={`Batch data source ${idx + 1}`}
            className="native-select native-select--compact"
            value={row.dataSource}
            onChange={(e) => updateRow(idx, { dataSource: e.target.value as RetrievalDataSource })}
          >
            {RETRIEVAL_DATA_SOURCES.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.label}
              </option>
            ))}
          </select>
          <Button
            size="small"
            appearance="subtle"
            icon={<Delete20Regular />}
            aria-label={`Remove batch query ${idx + 1}`}
            disabled={rows.length <= 1}
            onClick={() => removeRow(idx)}
          />
        </div>
      ))}
      <div className="env-row" style={{ marginTop: 8 }}>
        <Button
          size="small"
          appearance="secondary"
          icon={<Add16Regular />}
          disabled={rows.length >= MAX_BATCH_REQUESTS}
          onClick={addRow}
        >
          Add query
        </Button>
        <Button
          size="small"
          appearance="primary"
          icon={<Play20Regular />}
          disabled={running || rows.some((r) => !r.queryString.trim())}
          onClick={() => void runMatrix()}
        >
          {running ? 'Running $batch…' : `Run $batch (${rows.length})`}
        </Button>
        {durationMs !== null ? (
          <span className="field-help">Whole-batch latency: {durationMs} ms</span>
        ) : null}
      </div>
      {error ? <p className="inline-error">{error}</p> : null}
      {results.length > 0 ? (
        <table className="check-table" style={{ marginTop: 10 }} aria-label="Batch matrix results">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Query</th>
              <th scope="col">Source</th>
              <th scope="col">Status</th>
              <th scope="col">Hits</th>
              <th scope="col">Top score</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td>{r.query}</td>
                <td>
                  <code>{r.dataSource}</code>
                </td>
                <td>{r.status}</td>
                <td>{r.hitCount}</td>
                <td>{r.topScore !== undefined ? r.topScore.toFixed(2) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </details>
  );
}
