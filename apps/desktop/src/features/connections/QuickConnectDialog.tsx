import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
} from '@fluentui/react-components';
import {
  CheckmarkCircle20Regular,
  Copy20Regular,
  Dismiss20Regular,
  Info20Regular,
  Open16Regular,
  Play16Filled,
  PlugConnected20Regular,
  Stop16Filled,
  Warning20Regular,
} from '@fluentui/react-icons';
import { createProfile, useAppStore, type ConnectionProfile } from '@/app/store';
import { useAuthStore } from '@/app/auth-store';
import { ensureOidcScopes, SCOPE } from '@/lib/scopes';
import { desktop, isTauriRuntime, openExternalUrl, toApiError } from '@/lib/ipc';
import { copyText } from '@/lib/download';
import { WORKIQ_MCP_ENDPOINT } from '@/lib/connection-test';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AZ_CREATE_CMD =
  'az ad app create --display-name "WorkIQ Studio" --sign-in-audience AzureADMyOrg --public-client-redirect-uris http://localhost --is-fallback-public-client true';

type PresetId = 'workiq-read' | 'workiq-ask' | 'graph-copilot';

interface TenantPreset {
  id: PresetId;
  title: string;
  badge: string;
  description: string;
  scopes: string[];
  endpoint?: string;
}

const PRESETS: TenantPreset[] = [
  {
    id: 'workiq-read',
    title: 'Work IQ (Read-only)',
    badge: 'Recommended',
    description: 'Safe read access for MCP Playground and Work IQ paths.',
    scopes: [SCOPE.workiqRead],
    endpoint: WORKIQ_MCP_ENDPOINT,
  },
  {
    id: 'workiq-ask',
    title: 'Work IQ (Ask & Agents)',
    badge: 'Full Work IQ',
    description: 'Adds WorkIQAgent.Ask for Ask, Retrieve, A2A and REST chat.',
    scopes: [SCOPE.workiqRead, SCOPE.workiqAsk],
    endpoint: WORKIQ_MCP_ENDPOINT,
  },
  {
    id: 'graph-copilot',
    title: 'Microsoft Graph & Copilot',
    badge: 'Graph',
    description: 'User.Read, Files.Read.All & Sites.Read.All for Graph & Retrieval.',
    scopes: [SCOPE.graphUserRead, SCOPE.graphFilesRead, SCOPE.graphSitesRead],
  },
];

function suggestedName(tenant: string, preset: TenantPreset): string {
  const clean = tenant.trim().replace(/\.onmicrosoft\.com$/i, '');
  const shortPreset =
    preset.id === 'graph-copilot'
      ? 'Graph'
      : preset.id === 'workiq-ask'
        ? 'Work IQ Ask'
        : 'Work IQ';
  return clean ? `${clean} · ${shortPreset}` : `${shortPreset} connection`;
}

export interface QuickConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted?: (profile: ConnectionProfile, signedIn: boolean) => void;
}

export function QuickConnectDialog({
  open,
  onOpenChange,
  onCompleted,
}: QuickConnectDialogProps) {
  useDialogFocusReturn(open);
  const upsertProfile = useAppStore((state) => state.upsertProfile);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const addToast = useAppStore((state) => state.addToast);

  const [presetId, setPresetId] = useState<PresetId>('workiq-read');
  const [tenant, setTenant] = useState('');
  const [clientId, setClientId] = useState('');
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectNotice, setDetectNotice] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);
  const [showCliHelper, setShowCliHelper] = useState(false);

  const isDesktop = isTauriRuntime();
  const preset = PRESETS.find((item) => item.id === presetId) ?? PRESETS[0]!;

  useEffect(() => {
    if (!open) {
      setError(null);
      setDetectNotice(null);
      setBusyProfileId(null);
      return;
    }
    setTenant('');
    setClientId('');
    setName('');
    setNameTouched(false);
    setError(null);
    setDetectNotice(null);
    setShowCliHelper(false);
  }, [open]);

  const autoDetectFromAz = async () => {
    if (!isDesktop) return;
    setDetecting(true);
    setError(null);
    setDetectNotice(null);
    try {
      const result = await desktop.detectAzureCli();
      if (result.tenant) setTenant(result.tenant);
      if (result.appId) setClientId(result.appId);
      if (result.message) {
        if (result.found) setDetectNotice(result.message);
        else setError(result.message);
      }
    } catch (caught) {
      setError(toApiError(caught).message);
    } finally {
      setDetecting(false);
    }
  };

  const effectiveName = nameTouched ? name : suggestedName(tenant, preset);

  const validateAndBuild = (): ConnectionProfile | null => {
    const cleanTenant = tenant.trim();
    const cleanClient = clientId.trim();
    const cleanName = effectiveName.trim();

    if (!cleanTenant) {
      setError('Enter your tenant domain (e.g. contoso.onmicrosoft.com) or Tenant ID.');
      return null;
    }
    if (!/^[A-Za-z0-9.-]+$/.test(cleanTenant)) {
      setError('Tenant must be a domain, GUID, or alias (organizations/common) — not a URL.');
      return null;
    }
    if (!UUID_RE.test(cleanClient)) {
      setError('Enter the Application (client) ID GUID from your Microsoft Entra app registration.');
      return null;
    }
    const base = createProfile(cleanName || suggestedName(cleanTenant, preset), cleanClient, cleanTenant);
    return {
      ...base,
      scopes: ensureOidcScopes(preset.scopes),
      endpoint: preset.endpoint,
    };
  };

  const resetForm = () => {
    setTenant('');
    setClientId('');
    setName('');
    setNameTouched(false);
    setError(null);
    setShowCliHelper(false);
  };

  const saveOnly = () => {
    const profile = validateAndBuild();
    if (!profile) return;
    upsertProfile(profile);
    updateSettings({ activeProfileId: profile.id });
    addToast({
      tone: 'success',
      title: 'Tenant connection saved',
      body: `“${profile.name}” is now your active profile.`,
    });
    onCompleted?.(profile, false);
    onOpenChange(false);
  };

  const saveAndSignIn = async () => {
    const profile = validateAndBuild();
    if (!profile) return;

    upsertProfile(profile);
    updateSettings({ activeProfileId: profile.id });

    if (!isDesktop) {
      addToast({
        tone: 'info',
        title: 'Tenant saved (Browser preview)',
        body: 'Interactive Microsoft sign-in runs in the desktop app. Your profile is ready for desktop use.',
      });
      resetForm();
      onCompleted?.(profile, false);
      onOpenChange(false);
      return;
    }

    setError(null);
    setBusyProfileId(profile.id);
    try {
      const status = await desktop.authBegin({
        profileId: profile.id,
        clientId: profile.clientId,
        tenant: profile.tenant,
        scopes: ensureOidcScopes(profile.scopes),
      });
      useAuthStore.getState().setStatus(profile.id, status);
      addToast({
        tone: 'success',
        title: `Signed in${status.account?.displayName ? ` as ${status.account.displayName}` : ''}`,
        body: `Connected to ${profile.tenant}. Tokens stay in the desktop backend.`,
      });
      resetForm();
      onCompleted?.(profile, true);
      onOpenChange(false);
    } catch (caught) {
      const apiErr = toApiError(caught);
      setError(
        apiErr.code === 'sign_in_cancelled'
          ? 'Sign-in was cancelled. Your tenant profile is saved — you can try signing in again anytime.'
          : apiErr.message,
      );
    } finally {
      setBusyProfileId(null);
    }
  };

  const cancelSignIn = () => {
    if (busyProfileId) {
      void desktop.authCancel(busyProfileId).catch(() => undefined);
    }
  };

  const copyCli = async () => {
    const ok = await copyText(AZ_CREATE_CMD);
    addToast({
      tone: ok ? 'success' : 'error',
      title: ok ? 'Azure CLI command copied' : 'Clipboard unavailable',
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open && busyProfileId) cancelSignIn();
        onOpenChange(data.open);
      }}
    >
      <DialogSurface className="quick-connect-dialog">
        <DialogBody>
          <DialogTitle
            action={
              <Button
                appearance="subtle"
                aria-label="Close dialog"
                icon={<Dismiss20Regular />}
                onClick={() => {
                  if (busyProfileId) cancelSignIn();
                  onOpenChange(false);
                }}
              />
            }
          >
            <span className="quick-connect__title">
              <PlugConnected20Regular aria-hidden="true" />
              Add Microsoft 365 tenant
            </span>
          </DialogTitle>

          <DialogContent className="quick-connect__content">
            <p className="quick-connect__lead">
              Choose a permission preset, enter your tenant and Entra app registration client ID,
              and sign in with your system browser. No client secret is needed.
            </p>

            {isDesktop ? (
              <div className="quick-connect__autodetect">
                <div>
                  <strong>Have Azure CLI signed in?</strong>
                  <span>Auto-fill your tenant and existing Work IQ Studio app registration.</span>
                </div>
                <Button
                  size="small"
                  appearance="secondary"
                  disabled={detecting || busyProfileId !== null}
                  onClick={() => void autoDetectFromAz()}
                >
                  {detecting ? 'Detecting…' : 'Auto-detect from Azure CLI'}
                </Button>
              </div>
            ) : null}

            {detectNotice ? (
              <div className="callout callout--info" role="status">
                <Info20Regular aria-hidden="true" />
                <span>{detectNotice}</span>
              </div>
            ) : null}

            <div className="quick-connect__section">
              <span className="field-label">1. What are you connecting to?</span>
              <div className="preset-grid" role="radiogroup" aria-label="Connection preset">
                {PRESETS.map((item) => {
                  const selected = item.id === presetId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`preset-card${selected ? ' preset-card--selected' : ''}`}
                      onClick={() => setPresetId(item.id)}
                      disabled={busyProfileId !== null}
                    >
                      <div className="preset-card__top">
                        <strong>{item.title}</strong>
                        <span className="preset-card__badge">{item.badge}</span>
                      </div>
                      <span className="preset-card__desc">{item.description}</span>
                      {selected ? (
                        <CheckmarkCircle20Regular
                          className="preset-card__check"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="quick-connect__section">
              <div className="quick-connect__field">
                <label className="field-label" htmlFor="qc-tenant">
                  2. Tenant domain or ID
                </label>
                <Input
                  id="qc-tenant"
                  value={tenant}
                  onChange={(_, data) => setTenant(data.value)}
                  placeholder="contoso.onmicrosoft.com or tenant GUID"
                  spellCheck={false}
                  disabled={busyProfileId !== null}
                />
                <div className="quick-connect__chips">
                  <span>Quick fill:</span>
                  <button
                    type="button"
                    className="mini-chip"
                    onClick={() => setTenant('organizations')}
                    disabled={busyProfileId !== null}
                  >
                    organizations
                  </button>
                  <button
                    type="button"
                    className="mini-chip"
                    onClick={() => setTenant('common')}
                    disabled={busyProfileId !== null}
                  >
                    common
                  </button>
                </div>
              </div>

              <div className="quick-connect__field">
                <div className="quick-connect__label-row">
                  <label className="field-label" htmlFor="qc-client-id">
                    3. Application (client) ID
                  </label>
                  <button
                    type="button"
                    className="text-link-button"
                    onClick={() => setShowCliHelper((current) => !current)}
                  >
                    {showCliHelper ? 'Hide setup help' : 'Need a Client ID?'}
                  </button>
                </div>
                <Input
                  id="qc-client-id"
                  value={clientId}
                  onChange={(_, data) => setClientId(data.value)}
                  placeholder="00000000-0000-0000-0000-000000000000"
                  spellCheck={false}
                  disabled={busyProfileId !== null}
                />

                {showCliHelper ? (
                  <div className="quick-connect__helper">
                    <p>
                      Create a public client app with redirect URI <code>http://localhost</code> in
                      Entra ID, or run this one-line Azure CLI command:
                    </p>
                    <pre className="code-block">{AZ_CREATE_CMD}</pre>
                    <div className="quick-connect__helper-actions">
                      <Button size="small" icon={<Copy20Regular />} onClick={() => void copyCli()}>
                        Copy CLI command
                      </Button>
                      <Button
                        size="small"
                        appearance="subtle"
                        icon={<Open16Regular />}
                        onClick={() =>
                          openExternalUrl(
                            'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
                          )
                        }
                      >
                        Open Entra App Registrations
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="quick-connect__field">
                <label className="field-label" htmlFor="qc-name">
                  Connection label (optional)
                </label>
                <Input
                  id="qc-name"
                  value={effectiveName}
                  maxLength={80}
                  onChange={(_, data) => {
                    setNameTouched(true);
                    setName(data.value);
                  }}
                  placeholder="Contoso · Work IQ"
                  disabled={busyProfileId !== null}
                />
              </div>
            </div>

            {busyProfileId ? (
              <div className="callout callout--info" role="status">
                <Info20Regular aria-hidden="true" />
                <span>
                  <strong>Waiting for your system browser…</strong> Complete sign-in with Microsoft
                  to finish connecting.
                </span>
              </div>
            ) : null}

            {error ? (
              <div className="callout callout--warning" role="alert">
                <Warning20Regular aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}
          </DialogContent>

          <DialogActions>
            {busyProfileId ? (
              <Button appearance="secondary" icon={<Stop16Filled />} onClick={cancelSignIn}>
                Cancel sign-in
              </Button>
            ) : (
              <>
                <Button appearance="subtle" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                {isDesktop ? (
                  <Button appearance="secondary" onClick={saveOnly}>
                    Save only
                  </Button>
                ) : null}
                <Button
                  appearance="primary"
                  icon={<Play16Filled />}
                  onClick={() => void saveAndSignIn()}
                >
                  {isDesktop ? 'Save & Sign in with Microsoft' : 'Save tenant'}
                </Button>
              </>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
