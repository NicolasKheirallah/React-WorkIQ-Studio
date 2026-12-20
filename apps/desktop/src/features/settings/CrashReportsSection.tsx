import { useEffect, useState } from 'react';
import { Button, Switch } from '@fluentui/react-components';
import { Delete20Regular, Info20Regular } from '@fluentui/react-icons';
import { useAppStore } from '@/app/store';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  clearCrashReports,
  deleteCrashReport,
  listCrashReports,
  type CrashReport,
} from '@/lib/crash-reports';

const KIND_LABEL: Record<CrashReport['kind'], string> = {
  'render-error': 'Render error',
  'window-error': 'Window error',
  'unhandled-rejection': 'Unhandled rejection',
};

export function CrashReportsSection() {
  const enabled = useAppStore((state) => state.settings.localCrashReports);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [reports, setReports] = useState<CrashReport[] | null>(null);
  const [problem, setProblem] = useState('');
  const [clearOpen, setClearOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void listCrashReports()
      .then((loaded) => {
        if (active) setReports(loaded);
      })
      .catch(() => {
        if (active) setProblem('Could not read local crash reports.');
      });
    return () => {
      active = false;
    };
  }, []);

  const remove = async (id: string) => {
    try {
      await deleteCrashReport(id);
      setReports((current) => current?.filter((report) => report.id !== id) ?? []);
    } catch {
      setProblem('Could not delete that local crash report.');
    }
  };

  return (
    <>
      <div className="settings-row">
        <div>
          <strong>Save local crash diagnostics (opt-in)</strong>
          <p>
            Off by default. When on, React render errors and unhandled window errors save a redacted
            message and component stack on this computer. Nothing is uploaded or sent. Redaction is
            pattern-based, so avoid putting credentials in error text.
          </p>
        </div>
        <Switch
          checked={enabled}
          onChange={(_, data) => updateSettings({ localCrashReports: data.checked })}
          label={enabled ? 'On' : 'Off'}
          aria-label="Save local crash diagnostics"
        />
      </div>
      <div className="crash-reports" aria-label="Stored local crash reports">
        <div className="crash-reports__head">
          <h3>Local crash reports</h3>
          <span>{reports === null ? 'Loading…' : `${reports.length} saved`}</span>
        </div>
        <p className="field-help">
          These stay on this computer and are never sent. Turning capture off does not delete
          existing reports. This does not catch native crashes before the webview starts.
        </p>
        {problem ? <p className="inline-error">{problem}</p> : null}
        {reports && reports.length === 0 ? (
          <p className="crash-reports__empty">No local crash reports are stored.</p>
        ) : null}
        {reports && reports.length > 0 ? (
          <ul className="crash-reports__list">
            {reports.map((report) => (
              <li key={report.id}>
                <details className="crash-report">
                  <summary>
                    <time dateTime={report.occurredAt}>
                      {new Date(report.occurredAt).toLocaleString()}
                    </time>
                    <span>{KIND_LABEL[report.kind]}</span>
                    <span className="crash-report__preview">{report.message}</span>
                  </summary>
                  <pre
                    tabIndex={0}
                  >{`${report.message}\n\n${report.stack || 'No stack was captured.'}`}</pre>
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<Delete20Regular />}
                    onClick={() => void remove(report.id)}
                  >
                    Delete report
                  </Button>
                </details>
              </li>
            ))}
          </ul>
        ) : null}
        {reports && reports.length > 0 ? (
          <Button
            appearance="secondary"
            icon={<Delete20Regular />}
            onClick={() => setClearOpen(true)}
          >
            Clear crash reports
          </Button>
        ) : null}
        <div className="callout callout--info">
          <Info20Regular aria-hidden="true" />
          <span>
            Crash diagnostics contain error messages and stack traces, not request bodies or tokens.
            Read a report before sharing it. The general diagnostics copy in About does not include
            these reports.
          </span>
        </div>
      </div>
      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear local crash reports?"
        description="This permanently deletes all locally saved crash diagnostics. It does not change the capture setting or any traces."
        confirmLabel="Clear crash reports"
        onConfirm={async () => {
          await clearCrashReports();
          setReports([]);
        }}
        destructive
      />
    </>
  );
}
