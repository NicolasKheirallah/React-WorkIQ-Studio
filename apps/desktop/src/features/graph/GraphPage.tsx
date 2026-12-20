import { useState } from 'react';
import { defaultPlaygroundMode } from '@/lib/mode';
import { AuthContextBar } from '@/components/AuthContextBar';
import { Button, Checkbox, Field, Input, Select, Textarea } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  CompassNorthwest20Regular,
  Copy20Regular,
  Play20Regular,
  PlugConnected20Regular,
} from '@fluentui/react-icons';
import { redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { navigate } from '@/app/routes';
import { ModeSegmentedControl } from '@/components/ModeSegmentedControl';
import { SavedCalls } from '@/components/SavedCalls';
import { JsonView } from '@/components/JsonView';
import { copyText, downloadText } from '@/lib/download';
import {
  batchRows,
  buildGraphSdkSnippet,
  COPILOT_GRAPH_PRESETS,
  demoGraph,
  entityTypes,
  retryDelayMs,
  graphLinks,
  permissionHint,
  PERMISSION_MAP,
  SURFACE_PERMISSIONS,
  type GraphResponse,
  type GraphSdkLanguage,
} from '@/lib/graph-explorer';
import { desktop, toApiError } from '@/lib/ipc';
import { authFor, isDesktop, profilesFor } from '@/lib/profile-auth';

const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];
const BATCH = JSON.stringify({ requests: [{ id: '1', method: 'GET', url: '/me' }] }, null, 2);

export function GraphPage() {
  const profiles = useAppStore((state) => state.profiles);
  const usable = profilesFor(profiles, 'graph');
  const [mode, setMode] = useState<'demo' | 'live'>(defaultPlaygroundMode);
  const profileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setProfileId = (activeProfileId: string) => updateSettings({ activeProfileId });
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('/v1.0/me');
  const [body, setBody] = useState('');
  const [eventual, setEventual] = useState(false);
  const [retry, setRetry] = useState(false);
  const [filter, setFilter] = useState('');
  const [response, setResponse] = useState<GraphResponse | null>(null);
  // Kept from the reply as received: redaction for display would break a `$skiptoken` link.
  const [links, setLinks] = useState<{ next?: string; delta?: string }>({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sdkLang, setSdkLang] = useState<GraphSdkLanguage>('typescript');

  const profile = usable.find((entry) => entry.id === profileId) ?? usable[0];
  const hint = permissionHint(method, url);

  const send = async (target = url, verb = method) => {
    setProblem('');
    let parsed: unknown;
    if (verb !== 'GET' && verb !== 'DELETE' && body.trim()) {
      try {
        parsed = JSON.parse(body);
      } catch {
        setProblem('The body is not valid JSON.');
        return;
      }
    }
    setBusy(true);
    try {
      let next: GraphResponse;
      if (mode === 'demo') next = demoGraph(verb, target);
      else {
        if (!profile) throw new Error('Add a Microsoft Graph profile in Connections first.');
        const call = () =>
          desktop.graphRequest({
            auth: authFor(profile),
            method: verb,
            url: target,
            headers: eventual ? { ConsistencyLevel: 'eventual' } : {},
            ...(parsed === undefined ? {} : { body: parsed }),
          });
        next = await call();
        for (let attempt = 0; retry; attempt += 1) {
          const wait = retryDelayMs(verb, next.status, next.headers, attempt);
          if (wait === null) break;
          setProblem(`HTTP ${next.status}. Trying again in ${Math.round(wait / 1000)} s.`);
          await new Promise((resolve) => setTimeout(resolve, wait));
          next = await call();
        }
        setProblem('');
      }
      setLinks(graphLinks(next.body));
      setResponse({ ...next, body: redactValue(next.body) });
    } catch (error) {
      setProblem(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const preset = (verb: string, target: string, payload = '') => {
    setMethod(verb);
    setUrl(target);
    setBody(payload);
    setResponse(null);
    setLinks({});
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner retrieval-page">
        <header className="page-header">
          <div>
            <h1>Graph Explorer</h1>
            <p className="page-subtitle">
              Requests go only to <code>graph.microsoft.com</code>. Anything but GET asks for
              approval.
            </p>
          </div>
          <div className="page-header__actions">
            <Button
              appearance="secondary"
              icon={<PlugConnected20Regular />}
              onClick={() => navigate('connections')}
            >
              Graph profiles
            </Button>
          </div>
        </header>

        <AuthContextBar requiredApi="graph" />

        <div className="workbench-surface">
          <div className="workbench-split">
            <div className="workbench-pane workbench-pane--request">
              <div className="workbench-pane__head">
                <div>
                  <h2>Graph request</h2>
                  <p className="workbench-pane__sub">
                    Test Microsoft Graph v1.0 and beta endpoints with synthetic fixtures or a local
                    Graph profile.
                  </p>
                </div>
              </div>

              <div className="workbench-toolbar">
                <ModeSegmentedControl
                  mode={mode}
                  onChange={setMode}
                  desktopAvailable={isDesktop()}
                  liveLabel="Live Graph (desktop)"
                  ariaLabel="Graph execution mode"
                />
                {mode === 'live' ? (
                  <Field
                    label="Microsoft Graph profile"
                    style={{ minWidth: 200, flex: '1 1 200px' }}
                  >
                    <Select
                      size="small"
                      value={profile?.id ?? ''}
                      onChange={(_, data) => setProfileId(data.value)}
                    >
                      {usable.length === 0 ? <option value="">No Graph profile</option> : null}
                      {usable.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </div>

              <div className="preset-group">
                <span className="preset-group__label">Quick samples</span>
                <div className="preset-strip" role="group" aria-label="Graph quick samples">
                  <Button
                    size="small"
                    appearance="subtle"
                    onClick={() => preset('GET', '/v1.0/me/messages?$top=5')}
                  >
                    Messages
                  </Button>
                  <Button
                    size="small"
                    appearance="subtle"
                    onClick={() => preset('POST', '/v1.0/$batch', BATCH)}
                  >
                    $batch
                  </Button>
                  <Button
                    size="small"
                    appearance="subtle"
                    onClick={() => preset('GET', '/v1.0/me/messages/delta')}
                  >
                    Delta
                  </Button>
                  <Button
                    size="small"
                    appearance="subtle"
                    onClick={() => preset('GET', '/v1.0/$metadata')}
                  >
                    $metadata
                  </Button>
                </div>
              </div>

              <div className="preset-group">
                <span className="preset-group__label">Copilot &amp; connectors</span>
                <div
                  className="preset-strip"
                  role="group"
                  aria-label="Copilot and Connector presets"
                >
                  {COPILOT_GRAPH_PRESETS.map((item) => (
                    <Button
                      key={item.id}
                      size="small"
                      appearance="subtle"
                      onClick={() => preset(item.method, item.url, item.body ?? '')}
                    >
                      {item.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="workbench-field">
                <label className="field-label" htmlFor="graph-path-input">
                  Endpoint path
                </label>
                <div className="workbench-request-bar">
                  <Select
                    aria-label="Method"
                    value={method}
                    onChange={(_, data) => setMethod(data.value)}
                  >
                    {METHODS.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </Select>
                  <Input
                    id="graph-path-input"
                    className="workbench-request-bar__url"
                    aria-label="Graph path"
                    placeholder="/v1.0/me"
                    value={url}
                    onChange={(_, data) => setUrl(data.value)}
                  />
                  <Button
                    appearance="primary"
                    icon={<Play20Regular />}
                    disabled={busy}
                    onClick={() => void send()}
                  >
                    Send
                  </Button>
                </div>
                {hint ? <p className="field-help">{hint}</p> : null}
              </div>

              <div className="workbench-options">
                <Checkbox
                  checked={eventual}
                  onChange={(_, data) => setEventual(data.checked === true)}
                  label="ConsistencyLevel: eventual"
                />
                <Checkbox
                  checked={retry}
                  onChange={(_, data) => setRetry(data.checked === true)}
                  label="Retry a throttled GET (up to twice, waiting as asked)"
                />
              </div>

              {method !== 'GET' && method !== 'DELETE' ? (
                <Field label="Request body (JSON)">
                  <Textarea
                    aria-label="Request body (JSON)"
                    placeholder='{"requests": []}'
                    rows={5}
                    value={body}
                    onChange={(_, data) => setBody(data.value)}
                    style={{ width: '100%' }}
                  />
                </Field>
              ) : null}

              <SavedCalls
                surface="graph"
                current={() => ({ method, url, body, eventual })}
                onLoad={(data) => {
                  const verb = String(data.method);
                  preset(
                    METHODS.includes(verb) ? verb : 'GET',
                    String(data.url),
                    String(data.body ?? ''),
                  );
                  setEventual(data.eventual === true);
                }}
              />

              <p className="workbench-status" role="status">
                {problem || (busy ? 'Sending…' : '')}
              </p>
            </div>

            <div className="workbench-pane">
              {response ? (
                <section aria-label="Graph response" className="workbench-field">
                  <div className="workbench-pane__head">
                    <div>
                      <h2>
                        HTTP {response.status} · {response.durationMs} ms
                      </h2>
                      <p className="workbench-pane__sub">
                        {mode === 'demo'
                          ? 'SYNTHETIC DEMO — NOT MICROSOFT 365'
                          : 'Live Microsoft Graph response'}
                      </p>
                    </div>
                    <div className="workbench-actions">
                      {links.next ? (
                        <Button size="small" onClick={() => void send(links.next, 'GET')}>
                          Next page
                        </Button>
                      ) : null}
                      {links.delta ? (
                        <Button size="small" onClick={() => void send(links.delta, 'GET')}>
                          Check for changes (delta)
                        </Button>
                      ) : null}
                      <Button
                        size="small"
                        appearance="secondary"
                        icon={<Copy20Regular />}
                        onClick={() => void copyText(JSON.stringify(response.body, null, 2))}
                      >
                        Copy
                      </Button>
                      <Button
                        size="small"
                        appearance="secondary"
                        icon={<ArrowDownload20Regular />}
                        onClick={() =>
                          downloadText(
                            'graph-response.json',
                            typeof response.body === 'string'
                              ? response.body
                              : JSON.stringify(response.body, null, 2),
                          )
                        }
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                  {Object.keys(response.headers).length > 0 ? (
                    <p className="field-help">
                      {Object.entries(response.headers)
                        .map(([name, value]) => `${name}: ${value}`)
                        .join(' · ')}
                    </p>
                  ) : null}
                  {batchRows(response.body).length > 0 ? (
                    <table className="check-table" aria-label="Batch replies">
                      <thead>
                        <tr>
                          <th scope="col">Request</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {batchRows(response.body).map((row) => (
                          <tr key={row.id}>
                            <td>{row.id}</td>
                            <td>{row.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                  <GraphStructuredSummary
                    body={response.body}
                    onCopy={(text) => void copyText(text)}
                  />
                  {typeof response.body === 'string' && response.body.includes('<EntityType') ? (
                    <>
                      <Input
                        aria-label="Find an entity type"
                        placeholder="Find an entity type…"
                        value={filter}
                        onChange={(_, data) => setFilter(data.value)}
                      />
                      <ul aria-label="Entity types">
                        {entityTypes(response.body)
                          .filter((type) => type.name.toLowerCase().includes(filter.toLowerCase()))
                          .slice(0, 50)
                          .map((type) => (
                            <li key={type.name}>
                              <details>
                                <summary>
                                  {type.name} ({type.properties.length})
                                </summary>
                                <ul>
                                  {type.properties.map((property) => (
                                    <li key={property}>
                                      <code>{property}</code>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            </li>
                          ))}
                      </ul>
                    </>
                  ) : (
                    <JsonView value={response.body} label="Graph response body" />
                  )}
                </section>
              ) : (
                <div className="workbench-empty">
                  <span className="workbench-empty__icon" aria-hidden="true">
                    <CompassNorthwest20Regular />
                  </span>
                  <h2 className="workbench-empty__title">No Graph response yet</h2>
                  <p className="workbench-empty__body">
                    Choose a sample above or enter any Microsoft Graph path, then select{' '}
                    <strong>Send</strong> to inspect status, headers, paging links, and redacted
                    JSON.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="workbench-disclosures">
          <details className="page-extra">
            <summary>Graph SDK code snippet ({sdkLang})</summary>
            <div className="workbench-actions" style={{ marginBottom: 8 }}>
              {(['typescript', 'csharp', 'python', 'powershell'] as const).map((lang) => (
                <Button
                  key={lang}
                  size="small"
                  appearance={sdkLang === lang ? 'primary' : 'subtle'}
                  onClick={() => setSdkLang(lang)}
                >
                  {lang}
                </Button>
              ))}
              <Button
                size="small"
                appearance="secondary"
                icon={<Copy20Regular />}
                onClick={() => void copyText(buildGraphSdkSnippet(sdkLang, method, url, body))}
              >
                Copy snippet
              </Button>
            </div>
            <pre className="code-block code-block--text" tabIndex={0}>
              {buildGraphSdkSnippet(sdkLang, method, url, body)}
            </pre>
          </details>
          <details className="page-extra">
            <summary>Which permission opens what</summary>
            <table className="check-table">
              <thead>
                <tr>
                  <th scope="col">Permission</th>
                  <th scope="col">API</th>
                  <th scope="col">Opens</th>
                </tr>
              </thead>
              <tbody>
                {SURFACE_PERMISSIONS.map((entry) => (
                  <tr key={entry.scope}>
                    <td>
                      <code>{entry.scope}</code>
                    </td>
                    <td>{entry.api}</td>
                    <td>{entry.opens}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <details className="page-extra">
            <summary>Permissions by path</summary>
            <table className="check-table">
              <thead>
                <tr>
                  <th scope="col">Path</th>
                  <th scope="col">Method</th>
                  <th scope="col">Usually needs</th>
                </tr>
              </thead>
              <tbody>
                {PERMISSION_MAP.map((entry) => (
                  <tr key={`${entry.method} ${entry.label}`}>
                    <td>
                      <code>{entry.label}</code>
                    </td>
                    <td>{entry.method}</td>
                    <td>
                      <code>{entry.scope}</code>{' '}
                      {profile
                        ? profile.scopes.some((s) => s.endsWith(entry.scope))
                          ? '✓ in profile'
                          : '— not in profile'
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      </div>
    </div>
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Structured viewers for Meeting AI Insights, Connector Schemas, and Copilot Packages/Credits. */
function GraphStructuredSummary({
  body,
  onCopy,
}: {
  body: unknown;
  onCopy: (text: string) => void;
}) {
  if (!isRecord(body)) return null;

  // Connector schema properties with isQueryable filter helpers
  if (Array.isArray(body.properties) && body.baseType === 'microsoft.graph.externalItem') {
    const props = body.properties.filter(isRecord);
    return (
      <section style={{ margin: '12px 0' }} aria-label="Copilot Connector schema">
        <h3>Copilot Connector Schema ({props.length} properties)</h3>
        <table className="check-table">
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col">Type</th>
              <th scope="col">Queryable (KQL)</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {props.map((p, idx) => {
              const name = String(p.name ?? idx);
              const queryable = p.isQueryable === true;
              return (
                <tr key={name}>
                  <td>
                    <code>{name}</code>
                  </td>
                  <td>{String(p.type ?? '')}</td>
                  <td>{queryable ? 'Yes' : 'No'}</td>
                  <td>
                    {queryable ? (
                      <Button size="small" appearance="subtle" onClick={() => onCopy(`${name}:""`)}>
                        Copy KQL filter
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    );
  }

  // Meeting AI Insights viewer (notes, actionItems, mentions)
  const firstValue = Array.isArray(body.value) && isRecord(body.value[0]) ? body.value[0] : null;
  if (
    firstValue &&
    (Array.isArray(firstValue.meetingNotes) || Array.isArray(firstValue.actionItems))
  ) {
    const notes = Array.isArray(firstValue.meetingNotes)
      ? firstValue.meetingNotes.filter(isRecord)
      : [];
    const actions = Array.isArray(firstValue.actionItems)
      ? firstValue.actionItems.filter(isRecord)
      : [];
    const mentions =
      isRecord(firstValue.viewpoint) && Array.isArray(firstValue.viewpoint.mentionEvents)
        ? firstValue.viewpoint.mentionEvents.filter(isRecord)
        : [];
    return (
      <section style={{ margin: '12px 0' }} aria-label="Meeting AI Insights">
        <h3>Meeting AI Insights</h3>
        {notes.length > 0 ? (
          <>
            <h4>Notes ({notes.length})</h4>
            <ul>
              {notes.map((n, i) => (
                <li key={i}>
                  <strong>{String(n.title ?? 'Note')}:</strong> {String(n.text ?? '')}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {actions.length > 0 ? (
          <>
            <h4>Action items ({actions.length})</h4>
            <ul>
              {actions.map((a, i) => (
                <li key={i}>
                  <strong>{String(a.title ?? 'Action')}</strong>
                  {a.ownerDisplayName ? ` (${String(a.ownerDisplayName)})` : ''}:{' '}
                  {String(a.text ?? '')}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {mentions.length > 0 ? (
          <>
            <h4>Mentions ({mentions.length})</h4>
            <ul>
              {mentions.map((m, i) => (
                <li key={i}>{String(m.transcriptUtterance ?? JSON.stringify(m))}</li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    );
  }

  return null;
}
