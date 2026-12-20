import { useEffect, useState } from 'react';
import { Button } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  Copy20Regular,
  Delete20Regular,
  Info20Regular,
  ShieldCheckmark20Regular,
} from '@fluentui/react-icons';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { copyText, downloadText } from '@/lib/download';
import { useApprovals } from '@/lib/approvals';
import { useSnapshots } from '@/features/mcp/catalog-store';
import { clearCrashReports, listCrashReports } from '@/lib/crash-reports';
import { clearConversations, listConversations } from '@/lib/workiq-conversations';
import {
  buildPrivacyReport,
  clearSavedTraceViews,
  readSavedViewCount,
  type PrivacyCounts,
} from '@/lib/privacy-inventory';

interface PendingClear {
  label: string;
  description: string;
  run: () => Promise<void> | void;
}

interface InventoryRow {
  id: string;
  label: string;
  description: string;
  count: number | null;
  where: string;
  openLabel: string;
  open: () => void;
  clearLabel?: string;
  clear?: () => PendingClear;
}

function DataRow({
  row,
  onClear,
}: {
  row: InventoryRow;
  onClear: (pending: PendingClear) => void;
}) {
  const count = row.count;
  return (
    <div className="privacy-row">
      <div className="privacy-row__main">
        <h3>{row.label}</h3>
        <p>{row.description}</p>
        <span className="privacy-row__where">{row.where}</span>
      </div>
      <div className="privacy-row__count" aria-label={`${row.label} count`}>
        <strong>{count === null ? '…' : count}</strong>
        <span>{count === 1 ? ' record' : ' records'}</span>
      </div>
      <div className="privacy-row__actions">
        <Button appearance="subtle" size="small" onClick={row.open}>
          {row.openLabel}
        </Button>
        {row.clear && count !== null && count > 0 ? (
          <Button
            appearance="secondary"
            size="small"
            icon={<Delete20Regular />}
            onClick={() => onClear(row.clear!())}
          >
            {row.clearLabel ?? 'Clear'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function PrivacyCenterPage() {
  const profiles = useAppStore((state) => state.profiles);
  const settings = useAppStore((state) => state.settings);
  const addToast = useAppStore((state) => state.addToast);
  const traces = useLibraryStore((state) => state.traces);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const savedCalls = useLibraryStore((state) => state.savedCalls.length);
  const clearTraces = useLibraryStore((state) => state.clearTraces);
  const clearSavedRequests = useLibraryStore((state) => state.clearSavedRequests);
  const approvals = useApprovals((state) => state.entries);
  const snapshots = useSnapshots((state) => state.snapshots);
  const [conversations, setConversations] = useState<number | null>(null);
  const [crashReports, setCrashReports] = useState<number | null>(null);
  const [traceViews, setTraceViews] = useState(() => readSavedViewCount());
  const [pending, setPending] = useState<PendingClear | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([listConversations(), listCrashReports()])
      .then(([conversationList, crashList]) => {
        if (!active) return;
        setConversations(conversationList.length);
        setCrashReports(crashList.length);
      })
      .catch(() => {
        if (active) {
          setConversations(0);
          setCrashReports(0);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const counts: PrivacyCounts = {
    profiles: profiles.length,
    traces: traces.length,
    savedRequests: savedRequests.length + savedCalls,
    conversations: conversations ?? 0,
    crashReports: crashReports ?? 0,
    approvals: approvals.length,
    catalogSnapshots: snapshots.length,
    traceViews,
    environments: settings.environments.length,
  };
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const report = () =>
    JSON.stringify(
      buildPrivacyReport(counts, settings.traceRetention, new Date().toISOString()),
      null,
      2,
    );

  const copyReport = async () => {
    addToast(
      (await copyText(report()))
        ? { tone: 'success', title: 'Privacy inventory copied' }
        : { tone: 'warning', title: 'Could not copy the privacy inventory' },
    );
  };

  const downloadReport = () => {
    downloadText('workiq-studio-privacy-inventory.json', report());
  };

  const rows: InventoryRow[] = [
    {
      id: 'profiles',
      label: 'Connection profiles',
      description:
        'Profile name, tenant, client ID, scopes and endpoint. Refresh tokens live in the OS keychain through Rust, never in this inventory or localStorage.',
      count: profiles.length,
      where: 'App state (localStorage/WebView storage) · tokens in OS keychain',
      openLabel: 'Manage profiles',
      open: () => navigate('connections'),
    },
    {
      id: 'traces',
      label: 'Traces',
      description:
        'Sanitized requests, timings and — while “persist response bodies” is on — response payloads. They can contain enterprise content.',
      count: traces.length,
      where: 'SQLite on desktop · localStorage in the browser preview',
      openLabel: 'Trace Inspector',
      open: () => navigate('traces'),
      clearLabel: 'Clear traces',
      clear: () => ({
        label: 'Clear all traces?',
        description:
          'This permanently deletes every stored trace. Exported files are not affected.',
        run: clearTraces,
      }),
    },
    {
      id: 'requests',
      label: 'Saved requests',
      description:
        'Saved MCP requests, and requests saved from the Graph, A2A and Retrieval screens, with secrets redacted.',
      count: savedRequests.length + savedCalls,
      where: 'SQLite on desktop · localStorage in the browser preview',
      openLabel: 'Collections',
      open: () => navigate('collections'),
      clearLabel: 'Clear requests',
      clear: () => ({
        label: 'Clear all saved requests?',
        description:
          'This permanently deletes every saved request. Exported collection files are not affected.',
        run: clearSavedRequests,
      }),
    },
    {
      id: 'conversations',
      label: 'Work IQ conversations',
      description:
        'Local transcripts of Work IQ Explorer ask turns, including answers, citations and tool inputs/results. Not synced to a server.',
      count: conversations,
      where: 'workiq_conversations collection',
      openLabel: 'Work IQ Explorer',
      open: () => navigate('workiq'),
      clearLabel: 'Clear conversations',
      clear: () => ({
        label: 'Clear all Work IQ conversations?',
        description:
          'This permanently deletes every saved local transcript. Server-side history is not touched.',
        run: async () => {
          await clearConversations();
          setConversations(0);
        },
      }),
    },
    {
      id: 'crash-reports',
      label: 'Local crash diagnostics',
      description:
        'Opt-in only: redacted window/render error messages and stacks (at most ten). Never uploaded.',
      count: crashReports,
      where: 'crash_reports collection · off by default',
      openLabel: 'Open Settings',
      open: () => navigate('settings'),
      clearLabel: 'Clear crash reports',
      clear: () => ({
        label: 'Clear local crash reports?',
        description:
          'This deletes every locally saved crash diagnostic. It does not change the capture setting.',
        run: async () => {
          await clearCrashReports();
          setCrashReports(0);
        },
      }),
    },
    {
      id: 'approvals',
      label: 'Approval log',
      description:
        'A local convenience log of approved write calls and their outcomes, up to 500 entries.',
      count: approvals.length,
      where: 'workiq-studio.approvals.v1 (localStorage)',
      openLabel: 'Open Settings',
      open: () => navigate('settings'),
      clearLabel: 'Clear approval log',
      clear: () => ({
        label: 'Clear the approval log?',
        description:
          'This removes the local record of approved calls. It is not a tenant audit trail.',
        run: () => {
          useApprovals.setState({ entries: [] });
        },
      }),
    },
    {
      id: 'snapshots',
      label: 'Tool catalog snapshots',
      description:
        'Up to ten saved copies of a server’s tool definitions for comparison and drift checks.',
      count: snapshots.length,
      where: 'workiq-studio.catalog.v1 (localStorage)',
      openLabel: 'Open MCP Playground',
      open: () => navigate('mcp'),
      clearLabel: 'Clear catalog snapshots',
      clear: () => ({
        label: 'Clear all catalog snapshots?',
        description:
          'This removes every saved catalog snapshot. Your connected server is not changed.',
        run: () => {
          useSnapshots.setState({ snapshots: [] });
        },
      }),
    },
    {
      id: 'views',
      label: 'Saved trace views',
      description: 'Named trace filter combinations (query, status, tenant) kept on this computer.',
      count: traceViews,
      where: 'workiq-studio.trace-views.v1 (localStorage)',
      openLabel: 'Trace Inspector',
      open: () => navigate('traces'),
      clearLabel: 'Clear saved views',
      clear: () => ({
        label: 'Clear saved trace views?',
        description:
          'This removes your named trace filter views. Traces themselves are not affected.',
        run: () => {
          clearSavedTraceViews();
          setTraceViews(0);
        },
      }),
    },
    {
      id: 'environments',
      label: 'Variables',
      description:
        'Non-secret environment variables for placeholder substitution in MCP arguments.',
      count: settings.environments.length,
      where: 'App settings (localStorage)',
      openLabel: 'Open Settings',
      open: () => navigate('settings'),
    },
  ];

  const applyClear = async () => {
    if (!pending) return;
    const current = pending;
    setPending(null);
    try {
      await current.run();
      addToast({ tone: 'success', title: 'Local data cleared' });
    } catch {
      addToast({ tone: 'error', title: 'Could not clear local data' });
    }
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner privacy-page">
        <header className="page-header">
          <div>
            <h1>Privacy &amp; local data</h1>
            <p className="page-subtitle">
              What Work IQ Studio keeps on this computer, how many records exist, and how to remove
              them. No account, telemetry or cloud sync is involved.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              size="small"
              icon={<Copy20Regular />}
              onClick={() => void copyReport()}
            >
              Copy inventory
            </Button>
            <Button
              appearance="secondary"
              size="small"
              icon={<ArrowDownload20Regular />}
              onClick={downloadReport}
            >
              Download inventory
            </Button>
          </div>
        </header>

        <div className="callout callout--info privacy-lede">
          <ShieldCheckmark20Regular aria-hidden="true" />
          <span>
            <strong>No default telemetry.</strong> Studio sends data only when you explicitly make a
            call: sign in through Connections, send an MCP tool call, open a Graph/Work IQ/REST
            request, or follow an external link. There is no background upload from this page, no
            automatic update check and no remote crash reporting.
          </span>
        </div>

        <section className="privacy-summary" aria-labelledby="privacy-summary-heading">
          <div>
            <span className="privacy-kicker">On this computer</span>
            <h2 id="privacy-summary-heading">
              {total} local {total === 1 ? 'record' : 'records'} across {rows.length} data areas
            </h2>
            <p>
              Counts come from local stores on this device. An exported inventory contains counts,
              retention and the no-telemetry statement — no profile names, messages, arguments or
              credentials.
            </p>
          </div>
          <p className="privacy-retention">
            Trace retention is{' '}
            <strong>
              {settings.traceRetention === 0
                ? 'Keep all'
                : `newest ${settings.traceRetention.toLocaleString()}`}
            </strong>
            . Change it in Settings → Local data. It applies to traces only; other records remain
            until you clear them.
          </p>
        </section>

        <section className="privacy-inventory" aria-labelledby="privacy-inventory-heading">
          <div className="privacy-section-head">
            <h2 id="privacy-inventory-heading">Local data inventory</h2>
            <p>
              Counts are read from the stores, not inferred. Clear actions ask for confirmation and
              affect only this computer.
            </p>
          </div>
          <div className="privacy-rows">
            {rows.map((row) => (
              <DataRow key={row.id} row={row} onClear={(next) => setPending(next)} />
            ))}
          </div>
        </section>

        <section className="privacy-outbound" aria-labelledby="privacy-outbound-heading">
          <div className="privacy-section-head">
            <h2 id="privacy-outbound-heading">What can leave this machine</h2>
            <p>Only actions you initiate, to the service or URL that action names.</p>
          </div>
          <ul className="privacy-outbound__list">
            <li>
              <strong>Sign-in and token refresh</strong> — the Microsoft identity platform endpoints
              configured for a profile's tenant. Tokens stay in Rust; refresh tokens go to the OS
              keychain.
            </li>
            <li>
              <strong>MCP, Work IQ REST, Copilot APIs, A2A and Graph requests</strong> — only when
              you click Send, Run, Compare or Connect in a playground, using the profile you
              selected.
            </li>
            <li>
              <strong>External links</strong> — only when you choose an Open source / documentation
              link; the browser or desktop opens that URL.
            </li>
            <li>
              <strong>Never automatically</strong> — analytics, crash upload, background refresh,
              automatic update check or telemetry of any kind. See{' '}
              <button
                type="button"
                className="privacy-inline-link"
                onClick={() => navigate('permissions')}
              >
                Permission inspector
              </button>{' '}
              for what a configured scope permits.
            </li>
          </ul>
        </section>

        <div className="callout callout--subtle privacy-footnote">
          <Info20Regular aria-hidden="true" />
          <span>
            This inventory is a local convenience, not a formal privacy assessment or a tenant
            audit. Deleting local data does not revoke Entra consent or remove server-side data; do
            that in the Microsoft 365 admin centre. For backup/restore and retention limits see
            Settings → Local data and docs/RELEASE.md.
          </span>
        </div>
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.label ?? ''}
        description={pending?.description ?? ''}
        confirmLabel="Clear"
        cancelLabel="Cancel"
        onConfirm={applyClear}
        destructive
      />
    </div>
  );
}
