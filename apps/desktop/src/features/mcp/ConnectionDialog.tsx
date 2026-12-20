import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuthStore } from '@/app/auth-store';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
} from '@fluentui/react-components';
import {
  ArrowRepeatAll20Regular,
  Code20Regular,
  CloudArrowUp20Regular,
  Desktop20Regular,
} from '@fluentui/react-icons';
import { activeVariables, useAppStore, type McpTransportConfig } from '@/app/store';
import { resolveVariables } from '@/lib/variables';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import { desktop, isTauriRuntime, toApiError } from '@/lib/ipc';
import type { McpConnectResult } from '@/lib/ipc-types';
import { DEMO_CONNECT_INFO, DEMO_TOOLS } from '@/lib/demo';
import { ensureOidcScopes, IQ_ENDPOINT_PRESETS, requiredWorkIqScopes } from '@/lib/scopes';
import { splitArguments } from '@/lib/format';
import {
  activeConnectionFromResult,
  type ActiveConnection,
  type ConnectionKind,
} from './mcp-types';
import { WORKIQ_MCP_ENDPOINT } from '@/lib/connection-test';

function formatArgs(args: string[] | undefined): string {
  return (args ?? [])
    .map((arg) =>
      /[\s"'\\]/.test(arg) ? `"${arg.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : arg,
    )
    .join(' ');
}

function demoConnection(): ActiveConnection {
  return {
    kind: 'demo',
    label: 'Offline demo workspace',
    protocolVersion: DEMO_CONNECT_INFO.protocolVersion,
    era: DEMO_CONNECT_INFO.era,
    server: DEMO_CONNECT_INFO.server,
    capabilities: DEMO_CONNECT_INFO.capabilities,
    instructions: DEMO_CONNECT_INFO.instructions,
    tools: DEMO_TOOLS,
    warnings: DEMO_CONNECT_INFO.warnings,
    connectedAt: new Date().toISOString(),
    synthetic: true,
  };
}

interface ModeOption {
  kind: ConnectionKind;
  title: string;
  description: string;
  icon: ReactNode;
  tag: string;
}

const MODE_OPTIONS: ModeOption[] = [
  {
    kind: 'demo',
    title: 'Offline demo workspace',
    description:
      'Synthetic Work IQ-shaped tool catalog and fixtures. No network, no tenant, no credentials.',
    icon: <Desktop20Regular />,
    tag: 'Always available',
  },
  {
    kind: 'http',
    title: 'Remote MCP · Streamable HTTP',
    description:
      'Dual-era client: modern per-request metadata and legacy initialize-based revisions.',
    icon: <CloudArrowUp20Regular />,
    tag: 'Desktop app',
  },
  {
    kind: 'stdio',
    title: 'Local MCP · stdio process',
    description:
      'Launch a newline-delimited JSON-RPC server as a local child process you explicitly trust.',
    icon: <Code20Regular />,
    tag: 'Desktop app',
  },
];

export function ConnectionDialog({
  open,
  onOpenChange,
  currentConnection,
  onConnected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentConnection: ActiveConnection | null;
  onConnected: (connection: ActiveConnection) => void;
}) {
  useDialogFocusReturn(open);
  const profiles = useAppStore((state) => state.profiles);
  const activeProfileId = useAppStore((state) => state.settings.activeProfileId);
  const authStatuses = useAuthStore((state) => state.statuses);
  const lastTransport = useAppStore((state) => state.settings.lastMcpTransport);
  const setLastTransport = useAppStore((state) => state.setLastTransport);
  const [mode, setMode] = useState<ConnectionKind>('http');
  const [endpoint, setEndpoint] = useState(WORKIQ_MCP_ENDPOINT);
  const [profileId, setProfileId] = useState('');
  const [command, setCommand] = useState('npx');
  const [argsText, setArgsText] = useState('-y @microsoft/workiq mcp');
  const [trusted, setTrusted] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // The message sits under the form, which is taller than the dialog for a local command.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  useEffect(() => {
    if (!open) return;
    const preferred = currentConnection?.kind ?? lastTransport.kind;
    setMode(preferred);
    setEndpoint(
      lastTransport.endpoint ??
        (currentConnection?.kind === 'http' ? currentConnection.endpoint : undefined) ??
        WORKIQ_MCP_ENDPOINT,
    );
    setProfileId(
      lastTransport.profileId ??
        (currentConnection?.kind === 'http' ? currentConnection.profileId : undefined) ??
        activeProfileId ??
        profiles[0]?.id ??
        '',
    );
    setCommand(lastTransport.command ?? 'npx');
    setArgsText(formatArgs(lastTransport.args ?? ['-y', '@microsoft/workiq', 'mcp']));
    setTrusted(false);
    setError(null);
    setConnecting(false);
  }, [open, currentConnection, lastTransport, activeProfileId, profiles]);

  useEffect(() => {
    if (!open || !isTauriRuntime()) return;
    // If a saved profile exists and the endpoint is Work IQ, default to it for fewer clicks.
    if (
      profileId === '' &&
      endpoint === WORKIQ_MCP_ENDPOINT &&
      profiles.length === 1 &&
      profiles[0]
    ) {
      setProfileId(profiles[0].id);
    }
  }, [open, endpoint, profileId, profiles]);

  const selectedProfile = profiles.find((profile) => profile.id === profileId);
  const isWorkIqEndpoint = (() => {
    try {
      const { value } = resolveVariables(
        endpoint,
        activeVariables(useAppStore.getState().settings),
      );
      return new URL(value).hostname.toLowerCase() === 'workiq.svc.cloud.microsoft';
    } catch {
      return false;
    }
  })();

  const connectDemo = () => {
    const connection = demoConnection();
    const config: McpTransportConfig = { kind: 'demo', label: 'Offline demo' };
    setLastTransport(config);
    onConnected(connection);
    onOpenChange(false);
  };

  const connectHttp = async () => {
    const template = endpoint.trim();
    const { value: transportLabel, missing } = resolveVariables(
      template,
      activeVariables(useAppStore.getState().settings),
    );
    if (missing.length > 0) {
      setError(`Set ${missing.join(', ')} in the active environment, in Settings.`);
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(transportLabel);
    } catch {
      setError('Enter a valid endpoint URL, for example https://workiq.svc.cloud.microsoft/mcp.');
      return;
    }
    const loopback = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    if (parsed.username || parsed.password) {
      setError('Do not put credentials in the endpoint URL. Use a connection profile instead.');
      return;
    }
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
      setError(
        'The endpoint must use HTTPS. HTTP is allowed only for localhost/127.0.0.1/::1 development servers.',
      );
      return;
    }
    if (parsed.hash) {
      setError('Remove the URL fragment (#…) from the MCP endpoint.');
      return;
    }
    if (profileId) {
      if (!selectedProfile) {
        setError('The selected connection profile no longer exists.');
        return;
      }
      if (!selectedProfile.clientId || !selectedProfile.tenant) {
        setError(
          `Connection profile “${selectedProfile.name}” is incomplete. Edit it in Connections first.`,
        );
        return;
      }
    }
    if (isWorkIqEndpoint) {
      if (!selectedProfile) {
        setError(
          'The Work IQ remote MCP endpoint requires a signed-in Work IQ connection profile. Create one in Connections first, or choose Offline demo.',
        );
        return;
      }
      if (requiredWorkIqScopes(selectedProfile.scopes).length === 0) {
        setError(
          'The selected profile has no Work IQ permission scope. Edit it in Connections and enable at least WorkIQ.Read (or WorkIQAgent.Ask / WorkIQ.Act).',
        );
        return;
      }
    }
    if (!isTauriRuntime()) {
      setError(
        'Remote MCP connections need the Work IQ Studio desktop app. The browser build is an offline demo.',
      );
      return;
    }

    setConnecting(true);
    setError(null);
    try {
      const auth = selectedProfile
        ? {
            profileId: selectedProfile.id,
            clientId: selectedProfile.clientId,
            tenant: selectedProfile.tenant,
            scopes: ensureOidcScopes(selectedProfile.scopes),
          }
        : undefined;
      const result: McpConnectResult = await desktop.mcpHttpConnect({
        endpoint: transportLabel,
        auth,
        requiredScopes: selectedProfile ? requiredWorkIqScopes(selectedProfile.scopes) : [],
      });
      const connection = activeConnectionFromResult('http', result, {
        endpoint: transportLabel,
        profileId: selectedProfile?.id,
      });
      setLastTransport({
        kind: 'http',
        endpoint: template,
        profileId: selectedProfile?.id,
        label: connection.label,
      });
      onConnected(connection);
      onOpenChange(false);
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError.message);
    } finally {
      setConnecting(false);
    }
  };

  const connectStdio = async () => {
    if (!command.trim()) {
      setError('Enter the command for the local MCP server.');
      return;
    }
    if (!trusted) {
      setError('Confirm that you trust this command before launching it.');
      return;
    }
    if (!isTauriRuntime()) {
      setError('Local stdio MCP servers need the Work IQ Studio desktop app.');
      return;
    }
    const args = splitArguments(argsText);
    if (args.length > 100) {
      setError('Too many arguments. Keep the command list under 100 entries.');
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const result = await desktop.mcpStdioConnect({ command: command.trim(), args });
      const connection = activeConnectionFromResult('stdio', result, {
        command: command.trim(),
        args,
      });
      setLastTransport({
        kind: 'stdio',
        command: command.trim(),
        args,
        label: connection.label,
      });
      onConnected(connection);
      onOpenChange(false);
    } catch (caught) {
      setError(toApiError(caught).message);
    } finally {
      setConnecting(false);
    }
  };

  const handleConnect = async () => {
    if (connecting) return;
    if (mode === 'demo') {
      connectDemo();
    } else if (mode === 'http') {
      await connectHttp();
    } else {
      await connectStdio();
    }
  };

  const desktopOnly = !isTauriRuntime() && mode !== 'demo';
  const connectDisabled =
    connecting ||
    desktopOnly ||
    (mode === 'stdio' && (!trusted || !command.trim())) ||
    (mode === 'http' && !endpoint.trim());

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="connection-surface" aria-label="MCP connection">
        <DialogBody>
          <DialogTitle>Connect an MCP source</DialogTitle>
          <DialogContent className="connection-content">
            <p className="dialog-lede">
              Choose the source for this playground session. Credentials stay in the Rust backend
              and are never shown in the webview.
            </p>

            <div className="mode-grid" role="group" aria-label="Connection type">
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.kind}
                  type="button"
                  className={`mode-card${mode === option.kind ? ' mode-card--active' : ''}`}
                  aria-pressed={mode === option.kind}
                  onClick={() => {
                    setMode(option.kind);
                    setError(null);
                  }}
                >
                  <span className="mode-card__icon" aria-hidden="true">
                    {option.icon}
                  </span>
                  <span className="mode-card__body">
                    <span className="mode-card__title">{option.title}</span>
                    <span className="mode-card__description">{option.description}</span>
                  </span>
                  <span className="mode-card__tag">{option.tag}</span>
                </button>
              ))}
            </div>

            {mode === 'demo' && (
              <div className="mode-detail mode-detail--demo">
                <div className="callout callout--info">
                  <span>
                    <strong>Synthetic data only.</strong> Every tool result in this workspace is
                    generated locally by a fixture. The tool schemas follow the public Work IQ MCP
                    reference, but no request reaches Microsoft 365, and no response is real tenant
                    data.
                  </span>
                </div>
                <div className="fact-row">
                  <span>Protocol catalog</span>
                  <code>2026-07-28 · modern</code>
                </div>
                <div className="fact-row">
                  <span>Tools</span>
                  <code>{DEMO_TOOLS.length} synthetic definitions</code>
                </div>
              </div>
            )}

            {mode === 'http' && (
              <div className="mode-detail">
                <label className="field-label" htmlFor="mcp-endpoint">
                  MCP endpoint URL
                </label>
                <div className="env-row" style={{ marginBottom: 6 }}>
                  {IQ_ENDPOINT_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      size="small"
                      appearance={endpoint === preset.endpoint ? 'primary' : 'subtle'}
                      onClick={() => setEndpoint(preset.endpoint)}
                      title={preset.notes}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
                <Input
                  id="mcp-endpoint"
                  value={endpoint}
                  onChange={(_, data) => setEndpoint(data.value)}
                  placeholder={WORKIQ_MCP_ENDPOINT}
                  spellCheck={false}
                  autoComplete="off"
                />
                <p className="field-help">
                  Work IQ remote MCP defaults to <code>{WORKIQ_MCP_ENDPOINT}</code>. Only HTTPS
                  endpoints (or HTTP on loopback for local development) are accepted by the backend.
                </p>
                <label className="field-label" htmlFor="mcp-auth-profile">
                  Authentication
                </label>
                <select
                  id="mcp-auth-profile"
                  className="native-select"
                  value={profileId}
                  onChange={(event) => {
                    setProfileId(event.target.value);
                    const bound = profiles.find((entry) => entry.id === event.target.value);
                    if (bound?.endpoint) setEndpoint(bound.endpoint);
                  }}
                >
                  <option value="">No bearer token (custom/unauthenticated endpoint)</option>
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                      {authStatuses[profile.id]?.state === 'authenticated' ? ' (Signed in)' : ''}
                    </option>
                  ))}
                </select>
                <p className="field-help">
                  Work IQ endpoints require a saved profile with Entra ID admin consent. Choose “No
                  bearer token” only for servers that do not require authentication.
                </p>
                {isWorkIqEndpoint && profiles.length === 0 && (
                  <div className="callout callout--warning">
                    <span>
                      No connection profiles yet. Create one in <strong>Connections</strong> before
                      connecting to Work IQ.
                    </span>
                  </div>
                )}
                {selectedProfile && (
                  <div className="callout callout--info">
                    <span>
                      Signing in will request: {ensureOidcScopes(selectedProfile.scopes).join(', ')}
                      . A token is acquired by the desktop backend; it is never sent to the webview.
                    </span>
                  </div>
                )}
                {!isTauriRuntime() && (
                  <div className="callout callout--warning">
                    <span>
                      Remote MCP transport is implemented in the Rust backend and is available only
                      in the desktop app. This browser preview can use the offline demo.
                    </span>
                  </div>
                )}
              </div>
            )}

            {mode === 'stdio' && (
              <div className="mode-detail">
                <div className="callout callout--warning">
                  <span>
                    <strong>Local code execution.</strong> A stdio MCP server runs as an
                    operating-system process with your user permissions. Only launch commands you
                    trust. Work IQ Studio does not use a shell, does not install packages, and does
                    not add environment variables.
                  </span>
                </div>
                <label className="field-label" htmlFor="mcp-stdio-command">
                  Command
                </label>
                <Input
                  id="mcp-stdio-command"
                  value={command}
                  onChange={(_, data) => {
                    setCommand(data.value);
                    setTrusted(false);
                  }}
                  placeholder="npx"
                  spellCheck={false}
                  autoComplete="off"
                />
                <label className="field-label" htmlFor="mcp-stdio-args">
                  Arguments (shell-like quoting; passed directly as argv)
                </label>
                <Input
                  id="mcp-stdio-args"
                  value={argsText}
                  onChange={(_, data) => {
                    setArgsText(data.value);
                    setTrusted(false);
                  }}
                  placeholder="-y @microsoft/workiq mcp"
                  spellCheck={false}
                  autoComplete="off"
                />
                <div className="stdio-preview" aria-label="Command that will be launched">
                  <span className="stdio-preview__prompt" aria-hidden="true">
                    $
                  </span>
                  <code>
                    {command || '…'} {argsText}
                  </code>
                </div>
                <Checkbox
                  checked={trusted}
                  onChange={(_, data) => setTrusted(data.checked === true)}
                  label="I trust this command and understand it runs locally with my user permissions."
                />
                <p className="field-help">
                  Work IQ local CLI example (official docs):{' '}
                  <code>npx -y @microsoft/workiq mcp</code>. It needs Node.js and the tenant
                  prerequisites in the Work IQ docs. Use{' '}
                  <strong>Connections → Detect local CLI</strong>
                  to check for a globally installed <code>workiq</code>.
                </p>
                {!isTauriRuntime() && (
                  <div className="callout callout--warning">
                    <span>
                      The stdio client is implemented in the Rust backend and is available only in
                      the desktop app.
                    </span>
                  </div>
                )}
              </div>
            )}

            {error && (
              <MessageBar ref={errorRef} intent="error" className="dialog-error">
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="secondary"
              onClick={() => onOpenChange(false)}
              disabled={connecting}
            >
              Cancel
            </Button>
            <Button
              appearance="primary"
              icon={connecting ? <Spinner size="tiny" /> : <ArrowRepeatAll20Regular />}
              onClick={() => void handleConnect()}
              disabled={connectDisabled}
            >
              {connecting ? 'Connecting…' : mode === 'demo' ? 'Use demo catalog' : 'Connect'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
