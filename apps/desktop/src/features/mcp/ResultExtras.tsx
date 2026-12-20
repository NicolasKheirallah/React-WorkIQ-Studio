import { useEffect, useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { validateJsonSchema, type JsonSchema } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { copyText, downloadText } from '@/lib/download';
import { jsonLeaves, type JsonLeaf } from '@/lib/json-paths';
import { variableProblem } from '@/lib/variables';
import type { BlobResultView, McpAppResourceView, ResourceLinkView } from '@/lib/mcp-result';

const SAFE_PREVIEW_IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/** Preview and download binary payloads returned by `fetch_blob`. */
export function BlobPreview({ blob }: { blob: BlobResultView }) {
  const mime = blob.contentType.split(';')[0]?.trim().toLowerCase() ?? 'application/octet-stream';
  const isImage = SAFE_PREVIEW_IMAGES.has(mime) && blob.base64Content.length <= 2_000_000;
  const isText =
    (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml') &&
    blob.sizeBytes <= 256_000;

  let decodedText: string | null = null;
  if (isText) {
    try {
      decodedText = atob(blob.base64Content);
    } catch {
      decodedText = null;
    }
  }

  const saveBlob = () => {
    try {
      const bytes = Uint8Array.from(atob(blob.base64Content), (c) => c.charCodeAt(0));
      const file = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = (blob.blobName ?? 'workiq-blob.bin').replace(/[/\\:*?"<>|]/g, '_');
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      downloadText(`${blob.blobName ?? 'workiq-blob'}.b64.txt`, blob.base64Content);
    }
  };

  return (
    <section className="result-section" aria-label="Binary blob preview">
      <div className="result-section__label">
        Blob preview · <code>{mime}</code> · {blob.sizeBytes.toLocaleString()} bytes
        {blob.blobName ? ` · ${blob.blobName}` : ''}
      </div>
      <div className="env-row">
        <Button size="small" appearance="primary" onClick={saveBlob}>
          Save file
        </Button>
      </div>
      {isImage ? (
        <img
          src={`data:${mime};base64,${blob.base64Content}`}
          alt={blob.blobName ?? 'Fetched blob image'}
          style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 4, marginTop: 8 }}
        />
      ) : decodedText !== null ? (
        <pre className="code-block code-block--text" tabIndex={0}>
          {decodedText}
        </pre>
      ) : (
        <p className="field-hint">
          Binary content ({mime}) is not previewed inline. Use Save file to inspect it locally.
        </p>
      )}
    </section>
  );
}

/** Render MCP `resource_link` content blocks with an optional one-click `resources/read` action. */
export function ResourceLinksView({
  links,
  onReadResource,
}: {
  links: readonly ResourceLinkView[];
  onReadResource?: (uri: string) => void;
}) {
  if (links.length === 0) return null;
  return (
    <section className="result-section" aria-label="MCP resource links">
      <div className="result-section__label">Resource links ({links.length})</div>
      <ul className="leaf-list">
        {links.map((link) => (
          <li key={link.uri}>
            <strong>{link.title ?? link.name ?? link.uri}</strong> <code>{link.uri}</code>
            {link.mimeType ? ` · ${link.mimeType}` : ''}
            {link.description ? <p className="field-hint">{link.description}</p> : null}
            {onReadResource ? (
              <Button size="small" appearance="subtle" onClick={() => onReadResource(link.uri)}>
                Read via resources/read
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Opt-in sandboxed iframe renderer for MCP Apps (`ui://` resources) with controlled postMessage bridge. */
export function McpAppSandbox({
  app,
  onFetchHtml,
  onPrefillToolCall,
}: {
  app: McpAppResourceView;
  onFetchHtml?: (uri: string) => Promise<string | null>;
  onPrefillToolCall?: (name: string, args: Record<string, unknown>) => void;
}) {
  const [consented, setConsented] = useState(false);
  const [html, setHtml] = useState<string | null>(app.html ?? null);
  const [loading, setLoading] = useState(false);
  const [appRequests, setAppRequests] = useState<
    Array<{ method: string; name?: string; args?: Record<string, unknown>; raw: unknown }>
  >([]);

  useEffect(() => {
    if (!consented) return;
    const onMessage = (event: MessageEvent) => {
      // Sandboxed srcDoc iframes have origin "null". Only accept structured JSON-RPC objects.
      if (event.origin !== 'null' || !event.data || typeof event.data !== 'object') return;
      const msg = event.data as Record<string, unknown>;
      if (typeof msg.method !== 'string') return;
      const params =
        msg.params && typeof msg.params === 'object' ? (msg.params as Record<string, unknown>) : {};
      const name = typeof params.name === 'string' ? params.name : undefined;
      const args =
        params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : undefined;
      setAppRequests((prev) => [
        ...prev.slice(-9),
        { method: msg.method as string, name, args, raw: msg },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [consented]);

  const openApp = async () => {
    setConsented(true);
    if (!html && onFetchHtml) {
      setLoading(true);
      try {
        setHtml(await onFetchHtml(app.uri));
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <section className="result-section" aria-label="MCP App UI">
      <div className="result-section__label">
        MCP App UI · <code>{app.uri}</code>
      </div>
      {!consented ? (
        <div className="callout callout--warning">
          <div>
            <strong>Untrusted MCP App UI</strong>
            <p className="field-hint">
              This tool returned an interactive <code>ui://</code> resource. It renders inside a
              sandboxed iframe with no same-origin access, no storage, and no network access. Tool
              call messages from the app are never auto-executed.
            </p>
            <Button size="small" appearance="primary" onClick={() => void openApp()}>
              Render sandboxed MCP App
            </Button>
          </div>
        </div>
      ) : loading ? (
        <p className="field-hint">Loading MCP App resource…</p>
      ) : html ? (
        <>
          <iframe
            title={app.title ?? `MCP App ${app.uri}`}
            sandbox="allow-scripts"
            srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">${html}`}
            style={{
              width: '100%',
              minHeight: 320,
              border: '1px solid var(--colorNeutralStroke1)',
              borderRadius: 6,
              background: '#fff',
            }}
          />
          {appRequests.length > 0 ? (
            <div style={{ marginTop: 8 }}>
              <strong>App bridge requests ({appRequests.length})</strong>
              <ul className="leaf-list">
                {appRequests.map((req, idx) => (
                  <li key={idx}>
                    <code>{req.method}</code>
                    {req.name ? ` · ${req.name}` : ''}{' '}
                    {req.method === 'tools/call' && req.name && onPrefillToolCall ? (
                      <Button
                        size="small"
                        appearance="subtle"
                        onClick={() => onPrefillToolCall(req.name!, req.args ?? {})}
                      >
                        Prefill in Playground
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <p className="field-hint">
          No inline HTML was attached to <code>{app.uri}</code>. Connect to a live session that
          supports <code>resources/read</code> to fetch its content.
        </p>
      )}
    </section>
  );
}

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
