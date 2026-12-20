import { useEffect, useRef, useState } from 'react';
import { Button, Input, Spinner } from '@fluentui/react-components';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import {
  runSampleCall,
  testConnection,
  WORKIQ_MCP_ENDPOINT,
  type ConnectionTestReport,
  type TestStep,
} from '@/lib/connection-test';
import { copyText } from '@/lib/download';
import { desktop, isTauriRuntime } from '@/lib/ipc';
import type { AuthStatus } from '@/lib/ipc-types';
import { diagnose, DOCTOR_STATE_TEXT, doctorReport } from '@/lib/doctor';
import { adminConsentUrl, diagnosePermissions } from '@/lib/permissions';
import { activeResource } from '@/lib/scopes';
import { ErrorExplanations } from '@/components/ErrorExplanations';

const STATE_LABEL: Record<TestStep['state'], string> = {
  passed: 'Passed',
  failed: 'Failed',
  skipped: 'Skipped',
};

export function ConnectionChecks({
  profile,
  status,
}: {
  profile: ConnectionProfile;
  status: AuthStatus | undefined;
}) {
  const addToast = useAppStore((state) => state.addToast);
  const [endpoint, setEndpoint] = useState(profile.endpoint ?? WORKIQ_MCP_ENDPOINT);
  const [report, setReport] = useState<ConnectionTestReport | null>(null);
  const [busy, setBusy] = useState(false);
  const openSession = useRef<string | null>(null);
  const permissions = diagnosePermissions(profile.scopes, status);
  const checks = diagnose(profile.scopes, status, report);

  const closeSession = () => {
    if (openSession.current) void desktop.mcpDisconnect(openSession.current).catch(() => false);
    openSession.current = null;
  };
  // A test leaves a session open while its sample call is on offer.
  useEffect(() => closeSession, []);

  const test = async () => {
    closeSession();
    setBusy(true);
    setReport(null);
    const next = await testConnection(profile, endpoint.trim());
    openSession.current = next.sample?.sessionId ?? null;
    setReport(next);
    setBusy(false);
  };

  const sample = async () => {
    if (!report?.sample) return;
    setBusy(true);
    const step = await runSampleCall(report.sample);
    openSession.current = null;
    setReport({ steps: [...report.steps, step], tools: report.tools });
    setBusy(false);
  };

  const copyConsentLink = async () => {
    const ok = await copyText(adminConsentUrl(profile.tenant, profile.clientId));
    addToast(
      ok
        ? {
            tone: 'success',
            title: 'Consent link copied',
            body: 'Send it to a tenant administrator.',
          }
        : {
            tone: 'error',
            title: 'Clipboard unavailable',
            body: 'Could not copy from this window.',
          },
    );
  };

  const copyDoctorReport = async () => {
    const ok = await copyText(doctorReport(checks));
    addToast(
      ok
        ? { tone: 'success', title: 'Report copied' }
        : {
            tone: 'error',
            title: 'Clipboard unavailable',
            body: 'Could not copy from this window.',
          },
    );
  };

  return (
    <>
      <div className="connection-status-card">
        <h3 className="connection-status-card__label">Permissions</h3>
        <p>{permissions.summary}</p>
        {status?.message ? <ErrorExplanations text={status.message} /> : null}
        {permissions.rows.length > 0 ? (
          <table className="check-table">
            <thead>
              <tr>
                <th scope="col">Permission</th>
                <th scope="col">In token</th>
                <th scope="col">Consent</th>
              </tr>
            </thead>
            <tbody>
              {permissions.rows.map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                  </td>
                  <td>{row.granted === null ? 'Unknown' : row.granted ? 'Granted' : 'Missing'}</td>
                  <td>{row.needsAdminConsent ? 'Administrator' : 'User'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {permissions.consentRequired ? (
          <div className="check-actions">
            <p>Ask an administrator to grant consent, then sign out and sign in again.</p>
            <Button size="small" onClick={() => void copyConsentLink()}>
              Copy admin consent link
            </Button>
          </div>
        ) : null}
      </div>

      {activeResource(profile.scopes) === 'workiq' ? (
        <div className="connection-status-card">
          <h3 className="connection-status-card__label">Connection test</h3>
          <label className="field-label" htmlFor="connection-test-endpoint">
            MCP endpoint
          </label>
          <div className="check-run">
            <Input
              id="connection-test-endpoint"
              value={endpoint}
              onChange={(_, data) => setEndpoint(data.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <Button
              appearance="secondary"
              onClick={() => void test()}
              disabled={!isTauriRuntime() || busy || !endpoint.trim()}
            >
              Test connection
            </Button>
          </div>
          {!isTauriRuntime() ? (
            <p className="connection-help">The connection test needs the desktop app.</p>
          ) : null}
          <div aria-live="polite">
            {busy ? <Spinner size="tiny" label="Testing…" /> : null}
            {report ? (
              <ol className="check-steps">
                {report.steps.map((step) => (
                  <li key={step.id} data-state={step.state}>
                    <strong>
                      {STATE_LABEL[step.state]}: {step.title}
                    </strong>
                    <span>{step.detail}</span>
                    {step.advice ? <span>{step.advice}</span> : null}
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
          {report?.sample ? (
            <Button size="small" onClick={() => void sample()} disabled={busy}>
              Run sample read call: {report.sample.tool.name}
            </Button>
          ) : null}
        </div>
      ) : null}

      {activeResource(profile.scopes) === 'workiq' ? (
        <div className="connection-status-card">
          <h3 className="connection-status-card__label">Work IQ Doctor</h3>
          <table className="check-table">
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Result</th>
                <th scope="col">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.title}</td>
                  <td>{DOCTOR_STATE_TEXT[entry.state]}</td>
                  <td>{entry.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button size="small" onClick={() => void copyDoctorReport()}>
            Copy report
          </Button>
        </div>
      ) : null}
    </>
  );
}
