import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button, Input } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  ArrowUpload20Regular,
  ChevronRight20Regular,
  Copy20Regular,
  Delete20Regular,
  Folder20Regular,
  Play16Filled,
  Search20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { newId, redactValue, sanitizeForExport } from '@workiq-studio/core';
import { maskedSummary } from '@/lib/export-summary';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { JsonView } from '@/components/JsonView';
import { copyText, downloadText } from '@/lib/download';
import { formatDateTime, relativeTime } from '@/lib/format';
import type { SavedRequest } from '@/lib/ipc-types';
import { sampleRequests } from '@/lib/sample-requests';
import { SavedRequestTools } from './SavedRequestTools';
import { CollectionRunner } from './CollectionRunner';
import { fromHttpFile, fromPostman, isPostman, toHttpFile, toPostman } from '@/lib/interchange';

function transportLabel(kind: SavedRequest['transportKind']): string {
  if (kind === 'demo') return 'Synthetic demo';
  if (kind === 'http') return 'Remote MCP · HTTP';
  return 'Local MCP · stdio';
}

function validSavedRequest(raw: unknown): SavedRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return null;
  if (typeof candidate.toolName !== 'string' || !candidate.toolName.trim()) return null;
  if (
    !candidate.arguments ||
    typeof candidate.arguments !== 'object' ||
    Array.isArray(candidate.arguments)
  )
    return null;
  const transport = candidate.transportKind;
  if (transport !== 'demo' && transport !== 'http' && transport !== 'stdio') return null;
  const createdAt =
    typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date().toISOString();
  return {
    id: newId('request'),
    name: candidate.name.slice(0, 90),
    toolName: candidate.toolName.slice(0, 200),
    createdAt,
    transportKind: transport,
    arguments: redactValue(candidate.arguments) as Record<string, unknown>,
    ...(typeof candidate.endpoint === 'string' && candidate.endpoint.startsWith('https://')
      ? { endpoint: candidate.endpoint }
      : {}),
    ...(typeof candidate.command === 'string' ? { command: candidate.command.slice(0, 500) } : {}),
    ...(Array.isArray(candidate.args) &&
    candidate.args.every((arg): arg is string => typeof arg === 'string')
      ? { args: (candidate.args as string[]).slice(0, 100) }
      : {}),
    ...(typeof candidate.notes === 'string' && candidate.notes.trim()
      ? { notes: candidate.notes.slice(0, 500) }
      : {}),
    ...(typeof candidate.folder === 'string' && candidate.folder.trim()
      ? { folder: candidate.folder.slice(0, 60) }
      : {}),
    ...(Array.isArray(candidate.tags)
      ? {
          tags: candidate.tags
            .filter((tag): tag is string => typeof tag === 'string')
            .slice(0, 10)
            .map((tag) => tag.slice(0, 30)),
        }
      : {}),
    ...(candidate.favorite === true ? { favorite: true } : {}),
    ...(Array.isArray(candidate.assertions)
      ? {
          assertions: candidate.assertions
            .filter((line): line is string => typeof line === 'string')
            .slice(0, 20)
            .map((line) => line.slice(0, 200)),
        }
      : {}),
  };
}

export function CollectionsPage() {
  const requests = useLibraryStore((state) => state.savedRequests);
  const saveRequest = useLibraryStore((state) => state.saveRequest);
  const deleteRequest = useLibraryStore((state) => state.deleteRequest);
  const clearSavedRequests = useLibraryStore((state) => state.clearSavedRequests);
  const addToast = useAppStore((state) => state.addToast);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SavedRequest | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle
      ? requests.filter((request) =>
          `${request.name} ${request.toolName} ${request.notes ?? ''} ${request.transportKind} ${request.folder ?? ''} ${request.tags?.join(' ') ?? ''}`
            .toLowerCase()
            .includes(needle),
        )
      : requests;
    // Favorites first, then by folder; the sort is stable, so newest stays first within a group.
    return [...matching].sort(
      (a, b) =>
        Number(b.favorite ?? false) - Number(a.favorite ?? false) ||
        (a.folder ?? '').localeCompare(b.folder ?? ''),
    );
  }, [query, requests]);

  const exportAll = () => {
    if (requests.length === 0) return;
    const { value: sanitized, masked } = sanitizeForExport(requests, { redactEmails });
    const document = {
      schemaVersion: 1,
      kind: 'workiq-studio-collection',
      exportedAt: new Date().toISOString(),
      note: 'Sanitized export. OAuth tokens, refresh tokens and credential-shaped fields are never included.',
      requests: sanitized,
    };
    downloadText(
      `workiq-studio-collections-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(document, null, 2),
    );
    addToast({
      tone: 'success',
      title: 'Sanitized collection exported',
      body: `${requests.length} saved request${requests.length === 1 ? '' : 's'} written as JSON. ${maskedSummary(masked)}`,
    });
  };

  const copyRequest = async (request: SavedRequest) => {
    const ok = await copyText(
      JSON.stringify(sanitizeForExport(request, { redactEmails }).value, null, 2),
    );
    addToast(
      ok
        ? { tone: 'success', title: 'Saved request copied' }
        : { tone: 'error', title: 'Clipboard unavailable' },
    );
  };

  const importCollection = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    if (file.size > 2 * 1024 * 1024) {
      setImportError(
        'Import is limited to 2 MB so a malformed collection cannot exhaust local storage.',
      );
      return;
    }
    try {
      const text = await file.text();
      const http = /\.(http|rest)$/i.test(file.name) ? fromHttpFile(text) : null;
      const json: unknown = http ? null : JSON.parse(text);
      const parsed: unknown = http
        ? http.requests
        : isPostman(json)
          ? fromPostman(json).requests
          : json;
      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { requests?: unknown }).requests)
          ? ((parsed as { requests: unknown[] }).requests ?? [])
          : [];
      const valid = list
        .map(validSavedRequest)
        .filter((request): request is SavedRequest => request !== null);
      if (valid.length === 0) {
        setImportError(
          'No valid saved requests were found. Expected a JSON array or an object with a “requests” array.',
        );
        return;
      }
      for (const request of valid) await saveRequest(request);
      addToast({
        tone: 'success',
        title: `Imported ${valid.length} saved request${valid.length === 1 ? '' : 's'}`,
        body:
          list.length > valid.length
            ? `${list.length - valid.length} entry${list.length - valid.length === 1 ? ' was' : 's were'} rejected as invalid.`
            : 'All entries were validated and redacted.',
      });
    } catch (error) {
      setImportError(
        error instanceof SyntaxError
          ? 'That file is not valid JSON.'
          : `Import failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  };

  const exportAs = (format: 'postman' | 'http') => {
    const { value } = sanitizeForExport(requests, { redactEmails });
    const day = new Date().toISOString().slice(0, 10);
    if (format === 'postman') {
      downloadText(`workiq-${day}.postman_collection.json`, toPostman(value as SavedRequest[]));
    } else {
      downloadText(`workiq-${day}.http`, toHttpFile(value as SavedRequest[]), 'text/plain');
    }
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner">
        <header className="page-header">
          <div>
            <h1>Collections</h1>
            <p className="page-subtitle">
              Saved MCP requests with their transport hint and sanitized arguments. No credentials
              or tokens are stored here.
            </p>
          </div>
          {requests.length > 0 ? (
            <div className="page-actions">
              <Button
                appearance="secondary"
                icon={<ArrowUpload20Regular />}
                onClick={() => fileInputRef.current?.click()}
              >
                Import JSON
              </Button>
              <Button appearance="primary" icon={<ArrowDownload20Regular />} onClick={exportAll}>
                Export sanitized JSON
              </Button>
            </div>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json,.http,.rest"
            className="visually-hidden"
            onChange={(event) => void importCollection(event)}
            aria-label="Import saved requests from a file"
            tabIndex={-1}
          />
        </header>

        {importError ? (
          <div className="inline-error import-error" role="alert">
            <Warning20Regular aria-hidden="true" />
            <span>{importError}</span>
          </div>
        ) : null}

        {requests.length === 0 ? (
          <div className="large-empty">
            <div className="large-empty__icon" aria-hidden="true">
              <Folder20Regular />
            </div>
            <h2>No saved requests yet</h2>
            <p>
              Run a tool in the MCP Playground and choose <strong>Save</strong>. Saved requests keep
              the tool name, JSON arguments and transport hint on this machine. Import a collection
              exported from another machine when you are ready.
            </p>
            <div className="empty-actions">
              <Button appearance="primary" onClick={() => navigate('mcp')}>
                Open MCP Playground
              </Button>
              <Button appearance="secondary" onClick={() => fileInputRef.current?.click()}>
                Import a JSON collection
              </Button>
              <Button
                appearance="subtle"
                onClick={() => sampleRequests().forEach((request) => void saveRequest(request))}
              >
                Add example requests
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="list-toolbar list-toolbar--wide">
              <Input
                value={query}
                onChange={(_, data) => setQuery(data.value)}
                contentBefore={<Search20Regular aria-hidden="true" />}
                placeholder="Search by name, tool, transport or notes…"
                aria-label="Search saved requests"
                className="wide-search"
              />
              <span className="collection-count">
                {filtered.length} of {requests.length} saved request
                {requests.length === 1 ? '' : 's'}
              </span>
              <Button
                appearance="subtle"
                icon={<Delete20Regular />}
                onClick={() => setClearOpen(true)}
              >
                Clear all
              </Button>
            </div>

            <div className="env-row">
              <Button size="small" appearance="subtle" onClick={() => exportAs('postman')}>
                Export for Postman
              </Button>
              <Button size="small" appearance="subtle" onClick={() => exportAs('http')}>
                Export as .http
              </Button>
              <span className="field-help">Postman and .http files can also be imported.</span>
            </div>

            <CollectionRunner requests={filtered} />

            {filtered.length === 0 ? (
              <div className="pane-empty pane-empty--roomy">
                <strong>No saved requests match “{query}”.</strong>
                <p>Clear the search to show the whole collection.</p>
              </div>
            ) : (
              <div className="collection-list">
                {filtered.map((request) => (
                  <article className="saved-row" key={request.id}>
                    <div className="saved-row__head">
                      <div className="saved-row__title-wrap">
                        <h2>{request.name}</h2>
                        <div className="saved-row__meta">
                          <code>{request.toolName}</code>
                          <span>{transportLabel(request.transportKind)}</span>
                          <span title={formatDateTime(request.createdAt)}>
                            saved {relativeTime(request.createdAt)}
                          </span>
                        </div>
                        {request.notes ? <p className="saved-row__notes">{request.notes}</p> : null}
                      </div>
                      <div className="saved-row__actions">
                        <Button
                          appearance="secondary"
                          icon={<Play16Filled />}
                          onClick={() => navigate('mcp', { focus: `request:${request.id}` })}
                        >
                          Load in Playground
                        </Button>
                        <Button
                          appearance="subtle"
                          icon={<Copy20Regular />}
                          onClick={() => void copyRequest(request)}
                        >
                          Copy JSON
                        </Button>
                        <Button
                          appearance="subtle"
                          icon={<Delete20Regular />}
                          onClick={() => setDeleteTarget(request)}
                          aria-label={`Delete saved request ${request.name}`}
                          title="Delete saved request"
                        />
                      </div>
                    </div>
                    <SavedRequestTools request={request} />
                    <details className="saved-row__details">
                      <summary>
                        <ChevronRight20Regular className="saved-row__chevron" aria-hidden="true" />
                        <span>Arguments and transport details</span>
                      </summary>
                      <div className="saved-row__detail-grid">
                        <div>
                          <div className="result-section__label">Arguments</div>
                          <JsonView
                            value={request.arguments}
                            label={`Arguments for ${request.name}`}
                            maxChars={40_000}
                          />
                        </div>
                        <dl className="mini-facts">
                          <dt>Transport</dt>
                          <dd>{transportLabel(request.transportKind)}</dd>
                          {request.endpoint ? (
                            <>
                              <dt>Endpoint</dt>
                              <dd>
                                <code>{request.endpoint}</code>
                              </dd>
                            </>
                          ) : null}
                          {request.command ? (
                            <>
                              <dt>Command</dt>
                              <dd>
                                <code>
                                  {request.command} {(request.args ?? []).join(' ')}
                                </code>
                              </dd>
                            </>
                          ) : null}
                          <dt>Created</dt>
                          <dd>{formatDateTime(request.createdAt)}</dd>
                          <dt>Stored ID</dt>
                          <dd>
                            <code>{request.id}</code>
                          </dd>
                        </dl>
                      </div>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear all saved requests?"
        description="This permanently removes every saved request from local storage. Traces, connection profiles and settings are not affected. Exported collections are not changed."
        confirmLabel="Clear collections"
        destructive
        onConfirm={async () => {
          await clearSavedRequests();
          addToast({ tone: 'success', title: 'Saved requests cleared' });
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this saved request?"
        description={`“${deleteTarget?.name ?? ''}” will be removed from local storage. This cannot be undone.`}
        confirmLabel="Delete request"
        destructive
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteRequest(deleteTarget.id);
          setDeleteTarget(null);
          addToast({ tone: 'success', title: 'Saved request deleted' });
        }}
      />
    </div>
  );
}
