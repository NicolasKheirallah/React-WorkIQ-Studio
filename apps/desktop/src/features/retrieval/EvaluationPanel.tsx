import { useRef, useState } from 'react';
import { Button, Textarea } from '@fluentui/react-components';
import { sanitizeForExport } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { downloadText } from '@/lib/download';
import {
  diffEvaluations,
  evaluationReport,
  parseDataset,
  readEvaluationRun,
  runEvaluation,
  summarise,
  waitForSlot,
  type EvalResult,
} from '@/lib/evaluation';

const EXAMPLE = `{"id":"design-access","query":"How do I request access to the Contoso design system?","expectedUrls":[]}`;

/** Kept while the app is open, so switching pages does not lose a run. */
const kept = { dataset: '', results: [] as EvalResult[], baseline: [] as EvalResult[] };
const sent: number[] = [];

export function EvaluationPanel({
  live,
  blocked,
  search,
}: {
  live: boolean;
  blocked: boolean;
  search: (query: string) => Promise<{ urls: string[]; durationMs: number }>;
}) {
  const [dataset, setDataset] = useState(kept.dataset);
  const [results, setResults] = useState(kept.results);
  const [baseline, setBaseline] = useState(kept.baseline);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [repeats, setRepeats] = useState(1);
  const controller = useRef<AbortController | null>(null);
  const addToast = useAppStore((state) => state.addToast);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);

  const keep = (next: EvalResult[]) => {
    kept.results = next;
    setResults(next);
  };
  const fail = (title: string, error: unknown) =>
    addToast({ tone: 'error', title, body: error instanceof Error ? error.message : undefined });

  const run = async (resume: boolean) => {
    let cases;
    try {
      cases = parseDataset(dataset);
    } catch (error) {
      fail('Check the dataset', error);
      return;
    }
    if (cases.length === 0) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    const next = await runEvaluation(
      cases,
      resume ? results : [],
      async (query) => {
        if (live) sent.push(Date.now());
        return search(query);
      },
      {
        signal: abort.signal,
        repeats,
        onResult: keep,
        pause: async (entry) => {
          const wait = live ? waitForSlot(sent, Date.now()) : 0;
          setStatus(
            wait
              ? `Waiting ${Math.ceil(wait / 60_000)} min for the hourly limit before ${entry.id}.`
              : `Running ${entry.id}…`,
          );
          if (!wait) return;
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, wait);
            abort.signal.addEventListener('abort', () => {
              window.clearTimeout(timer);
              resolve();
            });
          });
        },
      },
    );
    keep(next);
    setStatus(`${next.length} of ${cases.length} cases run.`);
    setBusy(false);
  };

  const download = (kind: 'md' | 'json') => {
    const safe = sanitizeForExport(results, { redactEmails }).value as EvalResult[];
    if (kind === 'md') {
      downloadText('workiq-evaluation.md', evaluationReport(safe, baseline), 'text/markdown');
    } else {
      downloadText(
        'workiq-evaluation-run.json',
        JSON.stringify({ kind: 'workiq-studio-eval-run', schemaVersion: 1, cases: safe }, null, 2),
      );
    }
  };

  const total = summarise(results);
  const changes = diffEvaluations(baseline, results);

  return (
    <details className="evaluation">
      <summary>Evaluate a dataset of queries</summary>
      <p className="field-help">
        One JSON object per line: <code>query</code>, and optionally <code>id</code> and{' '}
        <code>expectedUrls</code>. Each case is one call with the settings above
        {live ? ', at most 200 an hour from this panel' : ' against the synthetic demo'}. This
        measures which sources come back, not the quality of an answer.
      </p>
      <Textarea
        aria-label="Evaluation dataset (JSON Lines)"
        value={dataset}
        placeholder={EXAMPLE}
        rows={4}
        onChange={(_, data) => {
          kept.dataset = data.value;
          setDataset(data.value);
        }}
        style={{ width: '100%' }}
      />
      <div className="env-row">
        <Button onClick={() => void run(false)} disabled={busy || blocked || !dataset.trim()}>
          Run dataset
        </Button>
        <Button onClick={() => void run(true)} disabled={busy || blocked || results.length === 0}>
          Resume
        </Button>
        <Button disabled={!busy} onClick={() => controller.current?.abort()}>
          Stop
        </Button>
        <label className="field-help">
          Runs per case{' '}
          <select
            className="native-select native-select--compact"
            value={repeats}
            onChange={(event) => setRepeats(Number(event.target.value))}
          >
            {[1, 3, 5].map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </label>
        <label className="field-help">
          Open dataset{' '}
          <input
            type="file"
            accept=".jsonl,.txt"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file || file.size > 1_000_000) return;
              void file.text().then((text) => {
                kept.dataset = text;
                setDataset(text);
              });
            }}
          />
        </label>
        <label className="field-help">
          Baseline run{' '}
          <input
            type="file"
            accept=".json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void file
                ?.text()
                .then((text) => {
                  kept.baseline = readEvaluationRun(text);
                  setBaseline(kept.baseline);
                })
                .catch((error) => fail('Could not read the baseline', error));
            }}
          />
        </label>
      </div>
      <p role="status">{status}</p>
      {results.length > 0 ? (
        <>
          <p>
            {total.scored} of {total.cases} cases scored, {total.failed} failed. Hit rate{' '}
            {Math.round(total.hitRate * 100)}%, mean recall {Math.round(total.meanRecall * 100)}%,
            MRR {total.mrr.toFixed(2)}.
            {total.stability === undefined
              ? ''
              : ` Stability ${Math.round(total.stability * 100)}%.`}
          </p>
          <p className="field-help">
            To see how two profiles are trimmed, run with one, use it as the baseline, switch
            profile and run again.
          </p>
          {baseline.length > 0 ? (
            <p>Against the baseline: {changes.length ? changes.join('; ') : 'no changes'}.</p>
          ) : null}
          <div className="env-row">
            <Button size="small" onClick={() => download('md')}>
              Report (Markdown)
            </Button>
            <Button size="small" onClick={() => download('json')}>
              Run (JSON)
            </Button>
            <Button
              size="small"
              appearance="subtle"
              onClick={() => {
                kept.baseline = results;
                setBaseline(results);
              }}
            >
              Use as baseline
            </Button>
          </div>
        </>
      ) : null}
    </details>
  );
}
