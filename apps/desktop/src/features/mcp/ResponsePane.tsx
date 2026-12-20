import { useEffect, useMemo, useState } from 'react';
import { Button, Spinner, Tab, TabList } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  Copy20Regular,
  ErrorCircle20Regular,
  Flash20Regular,
  Info20Regular,
  Open16Regular,
  Timer20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { JsonView } from '@/components/JsonView';
import { SignalSpine } from '@/components/SignalSpine';
import { SafeMarkdown } from './SafeMarkdown';
import {
  contentText,
  extractAskAnswer,
  extractBlobResult,
  extractMcpAppResource,
  extractResourceLinks,
  extractRetrievalResults,
  type RetrievalResultView,
} from '@/lib/mcp-result';
import { supportSummary, type Failure } from '@/lib/tool-error';
import { copyText } from '@/lib/download';
import { useAppStore } from '@/app/store';
import { formatDuration, truncateMiddle } from '@/lib/format';
import { openExternalUrl } from '@/lib/ipc';
import type { McpOutcome } from './mcp-types';
import { ScoreGauge } from '@/components/ScoreGauge';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { routeHref } from '@/app/routes';
import type { JsonSchema } from '@workiq-studio/core';
import {
  BlobPreview,
  ElapsedTime,
  McpAppSandbox,
  OutputSchemaCheck,
  ResourceLinksView,
  ResultExplorer,
} from './ResultExtras';

type ResultView = 'result' | 'raw';

function statusCopy(status: McpOutcome['status']): { label: string; className: string } {
  switch (status) {
    case 'success':
      return { label: 'Success', className: 'response-status response-status--success' };
    case 'tool_error':
      return { label: 'Tool error', className: 'response-status response-status--tool-error' };
    case 'cancelled':
      return { label: 'Cancelled', className: 'response-status response-status--cancelled' };
    case 'error':
      return { label: 'Error', className: 'response-status response-status--error' };
  }
}

function metadataLine(result: RetrievalResultView): string {
  const parts: string[] = [];
  if (result.entityType) parts.push(result.entityType);
  if (result.sensitivityLabelDisplayName) parts.push(result.sensitivityLabelDisplayName);
  if (result.contentProtection) parts.push(result.contentProtection);
  for (const key of ['source', 'lastModifiedDateTime']) {
    const value = result.metadata[key];
    if (typeof value === 'string' && value.trim()) {
      parts.push(value.length > 80 ? truncateMiddle(value, 80) : value);
    }
  }
  return parts.join(' · ');
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'invalid link';
  }
}

export function ResponsePane({
  toolName,
  outcome,
  isRunning,
  cancelRequested,
  outputSchema,
  onReadResource,
  onInspectEntityUrl,
  onFetchAppHtml,
  onPrefillToolCall,
}: {
  toolName: string | null;
  outcome: McpOutcome | null;
  isRunning: boolean;
  cancelRequested: boolean;
  outputSchema?: JsonSchema;
  onReadResource?: (uri: string) => void;
  onInspectEntityUrl?: (entityUrl: string) => void;
  onFetchAppHtml?: (uri: string) => Promise<string | null>;
  onPrefillToolCall?: (name: string, args: Record<string, unknown>) => void;
}) {
  const [view, setView] = useState<ResultView>('result');
  const addToast = useAppStore((state) => state.addToast);

  useEffect(() => {
    setView('result');
  }, [outcome?.trace?.id, outcome?.status]);

  const retrieval = useMemo(
    () => (outcome?.result ? extractRetrievalResults(outcome.result) : null),
    [outcome?.result],
  );
  const askAnswer = useMemo(
    () => (outcome?.result ? extractAskAnswer(outcome.result) : null),
    [outcome?.result],
  );
  const resultText = useMemo(
    () => (outcome?.result ? contentText(outcome.result) : ''),
    [outcome?.result],
  );
  const blobResult = useMemo(
    () => (outcome?.result ? extractBlobResult(outcome.result) : null),
    [outcome?.result],
  );
  const resourceLinks = useMemo(
    () => (outcome?.result ? extractResourceLinks(outcome.result) : []),
    [outcome?.result],
  );
  const mcpApp = useMemo(
    () => (outcome?.result ? extractMcpAppResource(outcome.result) : null),
    [outcome?.result],
  );

  const copyResult = async () => {
    if (!outcome?.result) return;
    const ok = await copyText(JSON.stringify(outcome.result, null, 2));
    addToast(
      ok
        ? {
            tone: 'success',
            title: 'Response copied',
            body: 'Credential-shaped fields were already redacted.',
          }
        : {
            tone: 'error',
            title: 'Clipboard unavailable',
            body: 'Could not copy the response from this window.',
          },
    );
  };

  const copyForSupport = async (failure: Failure) => {
    const ok = await copyText(
      supportSummary(failure, {
        toolName: outcome?.toolName ?? toolName ?? 'unknown',
        timestamp: outcome?.trace?.timestamp,
        studioCorrelationId: outcome?.trace?.correlationId,
      }),
    );
    addToast(
      ok
        ? { tone: 'success', title: 'Copied for support', body: 'Identifiers and outcome only.' }
        : {
            tone: 'error',
            title: 'Clipboard unavailable',
            body: 'Could not copy from this window.',
          },
    );
  };

  const status = outcome ? statusCopy(outcome.status) : null;

  return (
    <div className="pane">
      <div className="pane-header">
        <div className="pane-title">
          <Flash20Regular aria-hidden="true" />
          Response
          {status ? <span className={status.className}>{status.label}</span> : null}
        </div>
        <div className="pane-header__actions">
          {outcome ? (
            <>
              <span className="duration-chip">
                <Timer20Regular aria-hidden="true" /> {formatDuration(outcome.durationMs)}
              </span>
              <Button
                appearance="subtle"
                icon={<Copy20Regular />}
                onClick={() => void copyResult()}
                disabled={!outcome.result}
                aria-label="Copy response JSON"
                title="Copy redacted response JSON"
              />
            </>
          ) : null}
        </div>
      </div>

      <div className="pane-body response-body">
        {isRunning ? (
          <div className="response-loading" role="status" aria-live="polite">
            <Spinner size="small" aria-label="Running the tool" />
            <div>
              <strong>
                {cancelRequested ? 'Cancellation requested…' : 'Waiting for the MCP server…'}
              </strong>
              <p>
                Calling <code>{toolName ?? 'tool'}</code>. The program records only client-observed
                timing; it never invents internal Microsoft execution steps and never retries this
                call automatically.
              </p>
              <ElapsedTime />
            </div>
          </div>
        ) : !outcome ? (
          <div className="pane-empty pane-empty--roomy response-empty">
            <div className="empty-mark" aria-hidden="true">
              <SignalSpine size={34} />
            </div>
            <strong>No response yet</strong>
            <p>
              Pick a tool, review its arguments, then run it. Structured content, source metadata
              and raw JSON will appear here. Credential-shaped fields are redacted before display
              and storage.
            </p>
            <div className="empty-hints">
              <span>
                <Info20Regular aria-hidden="true" /> Read-only tools run without extra confirmation.
              </span>
              <span>
                <Warning20Regular aria-hidden="true" /> Write-like tools need explicit approval each
                time.
              </span>
            </div>
          </div>
        ) : outcome.status === 'cancelled' ? (
          <div className="response-state response-state--cancelled">
            <div className="response-state__mark" aria-hidden="true">
              <Timer20Regular />
            </div>
            <h2>Call cancelled</h2>
            <p>
              The request was cancelled after {formatDuration(outcome.durationMs)}. A cancellation
              notification was attempted. For a write-like call, the remote outcome may be unknown:
              Work IQ Studio will not retry it automatically. Check the target system before trying
              again.
            </p>
          </div>
        ) : outcome.status === 'error' ? (
          <div className="response-state response-state--error">
            <div className="response-state__mark" aria-hidden="true">
              <ErrorCircle20Regular />
            </div>
            <h2>The call did not complete</h2>
            <p className="response-error-message">
              {outcome.error ?? 'An unknown error occurred.'}
            </p>
            {outcome.failure ? (
              <FailureDetails failure={outcome.failure} onCopy={copyForSupport} />
            ) : null}
            {outcome.trace ? (
              <p className="response-error-note">
                The failed attempt was recorded in Trace Inspector. Nothing was retried
                automatically.
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="result-tabs">
              <TabList
                className="pane-tabs"
                size="small"
                selectedValue={view}
                onTabSelect={(_, data) => setView(data.value as ResultView)}
                aria-label="Response view"
              >
                <Tab value="result">Result</Tab>
                <Tab value="raw">Raw JSON</Tab>
              </TabList>
              <span className="result-origin">
                {outcome.trace?.synthetic ? 'Synthetic response' : 'Untrusted server response'}
              </span>
            </div>
            <UntrustedNotice content={outcome.result} />
            <OutputSchemaCheck schema={outputSchema} result={outcome.result} />

            {outcome.status === 'tool_error' ? (
              <div className="tool-error-banner" role="alert">
                <Warning20Regular aria-hidden="true" />
                <div>
                  <strong>The MCP server returned isError: true.</strong>
                  <p>
                    This is a tool-level error result, not a transport failure. Work IQ Studio
                    displays it unchanged (with secrets redacted) and did not retry the call.
                  </p>
                  {outcome.failure ? (
                    <FailureDetails failure={outcome.failure} onCopy={copyForSupport} />
                  ) : null}
                </div>
              </div>
            ) : null}

            {view === 'raw' ? (
              <div className="raw-result">
                <ResultExplorer result={outcome.result ?? {}} />
                <JsonView value={outcome.result ?? {}} label="Raw tool result JSON" />
              </div>
            ) : retrieval ? (
              <RetrievalResults results={retrieval} onInspectEntityUrl={onInspectEntityUrl} />
            ) : askAnswer ? (
              <AskAnswer answer={askAnswer} />
            ) : (
              <>
                {blobResult ? <BlobPreview blob={blobResult} /> : null}
                {mcpApp ? (
                  <McpAppSandbox
                    app={mcpApp}
                    onFetchHtml={onFetchAppHtml}
                    onPrefillToolCall={onPrefillToolCall}
                  />
                ) : null}
                {resourceLinks.length > 0 ? (
                  <ResourceLinksView links={resourceLinks} onReadResource={onReadResource} />
                ) : null}
                <GenericResult result={outcome.result ?? {}} text={resultText} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function FailureDetails({
  failure,
  onCopy,
}: {
  failure: Failure;
  onCopy: (failure: Failure) => Promise<void>;
}) {
  return (
    <div className="failure-details">
      <strong>{failure.label}</strong>
      <p>{failure.advice}</p>
      {failure.kind === 'forbidden' || failure.kind === 'sign_in' ? (
        <p>
          <a href={routeHref('connections')}>Check this profile’s permissions</a>
        </p>
      ) : null}
      {failure.correlationIds.map((id) => (
        <p key={id.name}>
          {id.name}: <code>{id.value}</code>
        </p>
      ))}
      <Button size="small" icon={<Copy20Regular />} onClick={() => void onCopy(failure)}>
        Copy for support
      </Button>
    </div>
  );
}

function RetrievalResults({
  results,
  onInspectEntityUrl,
}: {
  results: RetrievalResultView[];
  onInspectEntityUrl?: (entityUrl: string) => void;
}) {
  if (results.length === 0) {
    return (
      <div className="pane-empty">
        <strong>No grounding sources were returned.</strong>
        <p>The retrieval envelope was valid but contained an empty results array.</p>
      </div>
    );
  }
  return (
    <div className="retrieval-results">
      <div className="retrieval-heading">
        <span className="eyebrow">Retrieval grounding</span>
        <span>
          {results.length} {results.length === 1 ? 'source' : 'sources'} · metadata preserved
        </span>
      </div>
      {results.map((result, index) => (
        <article className="source-card" key={result.id ?? `${result.title}-${index}`}>
          <div className="source-card__head">
            <span className="source-index">{String(index + 1).padStart(2, '0')}</span>
            <div className="source-card__title-wrap">
              <h2 className="source-card__title">{result.title}</h2>
              <div className="source-card__meta">
                {metadataLine(result) || 'No source metadata was exposed.'}
              </div>
            </div>
            {result.relevanceScore !== undefined ? (
              <span
                className="score-chip"
                title="Score reported by the server; not produced by Studio"
              >
                score {result.relevanceScore.toFixed(2)}
                <ScoreGauge value={result.relevanceScore} />
              </span>
            ) : null}
          </div>
          {result.markdown ? (
            <SafeMarkdown className="source-markdown" source={result.markdown} />
          ) : (
            <p className="source-markdown">This result had no markdown text.</p>
          )}
          {result.url ? (
            <button
              type="button"
              className="source-link"
              onClick={() => openExternalUrl(result.url!)}
              title={result.url}
            >
              <Open16Regular aria-hidden="true" />
              <span>{safeHost(result.url)}</span>
              <span className="source-link__path">{truncateMiddle(result.url, 72)}</span>
            </button>
          ) : null}
          {result.entityUrl && onInspectEntityUrl ? (
            <div className="env-row" style={{ marginTop: 6 }}>
              <Button
                size="small"
                appearance="subtle"
                onClick={() => onInspectEntityUrl(result.entityUrl!)}
              >
                Inspect with fetch: {truncateMiddle(result.entityUrl, 48)}
              </Button>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}

function AskAnswer({ answer }: { answer: { response: string; conversationId?: string } }) {
  return (
    <div className="answer-card">
      <div className="answer-card__label">
        <span className="eyebrow">Agent answer</span>
        {answer.conversationId ? (
          <code className="conversation-chip" title="Conversation ID returned by the server">
            conversation {answer.conversationId}
          </code>
        ) : null}
      </div>
      <SafeMarkdown className="answer-text" source={answer.response} />
      <p className="answer-footnote">
        The tool returned this as a JSON string inside a text content block. Markdown is rendered as
        a limited safe subset; agent answers can be inaccurate, so verify important claims.
      </p>
    </div>
  );
}

function GenericResult({ result, text }: { result: Record<string, unknown>; text: string }) {
  const structured = result.structuredContent;
  const content = Array.isArray(result.content) ? result.content : [];
  const nonTextBlocks = content.filter(
    (block) =>
      block && typeof block === 'object' && (block as Record<string, unknown>).type !== 'text',
  ).length;
  const parsedText = useMemo(() => {
    if (!text.trim()) return null;
    if (!/^\s*[[{]/.test(text)) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }, [text]);

  return (
    <div className="generic-result">
      {structured !== undefined ? (
        <section className="result-section">
          <div className="result-section__label">Structured content</div>
          <JsonView value={structured} label="Structured tool result" />
        </section>
      ) : null}
      {text ? (
        <section className="result-section">
          <div className="result-section__label">Text content</div>
          {parsedText !== null && typeof parsedText === 'object' ? (
            <JsonView value={parsedText} label="Parsed tool text content" />
          ) : (
            <pre
              className="code-block code-block--text"
              tabIndex={0}
              aria-label="Tool text content"
            >
              {text}
            </pre>
          )}
        </section>
      ) : null}
      {structured === undefined && !text ? (
        <section className="result-section">
          <div className="result-section__label">Full result</div>
          <JsonView value={result} label="Tool result" />
        </section>
      ) : null}
      {nonTextBlocks > 0 ? (
        <div className="callout callout--subtle">
          <ArrowDownload20Regular aria-hidden="true" />
          <span>
            {nonTextBlocks} non-text content {nonTextBlocks === 1 ? 'block is' : 'blocks are'}{' '}
            present. Open Raw JSON to inspect their metadata; Studio does not automatically fetch
            remote resource links.
          </span>
        </div>
      ) : null}
      {typeof result.resultType === 'string' && result.resultType !== 'complete' ? (
        <div className="callout callout--warning">
          <span>
            Unsupported resultType <code>{result.resultType}</code>. No automatic continuation was
            attempted.
          </span>
        </div>
      ) : null}
    </div>
  );
}
