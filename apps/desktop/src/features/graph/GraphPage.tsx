import { useState } from 'react';
import { Button, Input, Textarea } from '@fluentui/react-components';
import { redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { SavedCalls } from '@/components/SavedCalls';
import { JsonView } from '@/components/JsonView';
import { copyText, downloadText } from '@/lib/download';
import {
  batchRows,
  demoGraph,
  entityTypes,
  retryDelayMs,
  graphLinks,
  permissionHint,
  PERMISSION_MAP,
  SURFACE_PERMISSIONS,
  type GraphResponse,
} from '@/lib/graph-explorer';
import { desktop, toApiError } from '@/lib/ipc';
import { authFor, isDesktop, profilesFor } from '@/lib/profile-auth';

const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];
const BATCH = JSON.stringify({ requests: [{ id: '1', method: 'GET', url: '/me' }] }, null, 2);

export function GraphPage() {
  const profiles = useAppStore((state) => state.profiles);
  const usable = profilesFor(profiles, 'graph');
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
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
      <div className="page-inner">
        <header>
          <h1>Graph Explorer</h1>
          <p className="page-subtitle">
            Requests go only to graph.microsoft.com. Anything but GET asks for approval.
          </p>
        </header>
        <div className="env-row">
          <label className="field-help">
            Mode{' '}
            <select
              className="native-select native-select--compact"
              value={mode}
              onChange={(event) => setMode(event.target.value as 'demo' | 'live')}
            >
              <option value="demo">Synthetic demo</option>
              <option value="live" disabled={!isDesktop()}>
                Live (desktop app)
              </option>
            </select>
          </label>
          <label className="field-help">
            Profile{' '}
            <select
              className="native-select native-select--compact"
              value={profile?.id ?? ''}
              onChange={(event) => setProfileId(event.target.value)}
            >
              {usable.length === 0 ? <option value="">No Graph profile</option> : null}
              {usable.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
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
          <Button size="small" appearance="subtle" onClick={() => preset('GET', '/v1.0/$metadata')}>
            $metadata
          </Button>
        </div>
        <div className="env-row">
          <select
            className="native-select native-select--compact"
            aria-label="Method"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          >
            {METHODS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <Input
            aria-label="Graph path"
            value={url}
            onChange={(_, data) => setUrl(data.value)}
            style={{ flex: 1, minWidth: 260 }}
          />
          <Button appearance="primary" disabled={busy} onClick={() => void send()}>
            Send
          </Button>
        </div>
        <label className="field-help">
          <input
            type="checkbox"
            checked={eventual}
            onChange={(e) => setEventual(e.target.checked)}
          />{' '}
          ConsistencyLevel: eventual
        </label>{' '}
        <label className="field-help">
          <input type="checkbox" checked={retry} onChange={(e) => setRetry(e.target.checked)} />{' '}
          Retry a throttled GET (up to twice, waiting as asked)
        </label>
        {hint ? <p className="field-help">{hint}</p> : null}
        {method !== 'GET' && method !== 'DELETE' ? (
          <Textarea
            aria-label="Request body (JSON)"
            rows={5}
            value={body}
            onChange={(_, data) => setBody(data.value)}
            style={{ width: '100%' }}
          />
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
        <p role="status">{problem || (busy ? 'Sending…' : '')}</p>
        {response ? (
          <section aria-label="Graph response">
            <h2>
              HTTP {response.status} · {response.durationMs} ms
            </h2>
            <p className="field-help">
              {Object.entries(response.headers)
                .map(([name, value]) => `${name}: ${value}`)
                .join(' · ')}
            </p>
            <div className="env-row">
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
                appearance="subtle"
                onClick={() => void copyText(JSON.stringify(response.body, null, 2))}
              >
                Copy
              </Button>
              <Button
                size="small"
                appearance="subtle"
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
            {typeof response.body === 'string' && response.body.includes('<EntityType') ? (
              <>
                <Input
                  aria-label="Find an entity type"
                  placeholder="Find an entity type"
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
        ) : null}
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
  );
}
