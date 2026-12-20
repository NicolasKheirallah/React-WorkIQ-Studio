import { useState } from 'react';
import { Button, Textarea } from '@fluentui/react-components';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { ErrorExplanations } from '@/components/ErrorExplanations';
import { copyText } from '@/lib/download';
import { explainError } from '@/lib/explain-error';
import { parseInsufficientScopeChallenge } from '@/lib/oauth-discovery';
import { scopeResource, shortScope, WORKIQ_RESOURCE } from '@/lib/scopes';

const COMMAND =
  'az ad app create --display-name "WorkIQ Studio" --sign-in-audience AzureADMyOrg --public-client-redirect-uris http://localhost --is-fallback-public-client true';

/** Creates the Work IQ service principal. Without it no app in the tenant can get a token. */
const ENABLE_COMMAND = 'az ad sp create --id fdcc1f02-fc51-4226-8753-f668596af7f7';
const ENABLE_GRAPH =
  'POST https://graph.microsoft.com/v1.0/servicePrincipals\n{ "appId": "fdcc1f02-fc51-4226-8753-f668596af7f7" }';

/** How to enable Work IQ and register the app, and a place to paste an error. */
export function RegistrationHelper({ profile }: { profile: ConnectionProfile }) {
  const addToast = useAppStore((state) => state.addToast);
  const upsertProfile = useAppStore((state) => state.upsertProfile);
  const [error, setError] = useState('');
  const permissions = profile.scopes.filter((scope) => scopeResource(scope) !== 'oidc');
  const stepUp = parseInsufficientScopeChallenge(error);

  const applyStepUpScopes = () => {
    if (!stepUp || stepUp.scopes.length === 0) return;
    const isWorkIq = permissions.some((s) => scopeResource(s) === 'workiq');
    const normalized = stepUp.scopes.map((s) =>
      isWorkIq && !s.includes('/') && s.startsWith('WorkIQ') ? `${WORKIQ_RESOURCE}/${s}` : s,
    );
    const merged = [...new Set([...profile.scopes, ...normalized])];
    upsertProfile({ ...profile, scopes: merged });
    addToast({
      tone: 'success',
      title: 'Step-up scopes added to profile',
      body: `Added ${stepUp.scopes.join(', ')}. Sign in again to acquire a token with the new scopes.`,
    });
  };

  const copy = async (command: string) => {
    const ok = await copyText(command);
    addToast({
      tone: ok ? 'success' : 'error',
      title: ok ? 'Command copied' : 'Clipboard unavailable',
    });
  };

  return (
    <div className="connection-status-card">
      <h3 className="connection-status-card__label">Help with setup and sign-in</h3>
      <details>
        <summary>Enable Work IQ in the tenant (once)</summary>
        <p>
          A Global Administrator runs this one time. Work IQ is billed by usage, so the tenant also
          needs a billing plan with the users assigned to it.
        </p>
        <pre className="code-block">{ENABLE_COMMAND}</pre>
        <Button size="small" onClick={() => void copy(ENABLE_COMMAND)}>
          Copy enable command
        </Button>
        <p className="field-help" style={{ marginTop: 8 }}>
          Microsoft Graph equivalent:
        </p>
        <pre className="code-block">{ENABLE_GRAPH}</pre>
        <Button size="small" appearance="subtle" onClick={() => void copy(ENABLE_GRAPH)}>
          Copy Graph request
        </Button>
      </details>
      <details>
        <summary>Register the app in Microsoft Entra ID</summary>
        <ol>
          <li>Create an app registration for one tenant, as a public client.</li>
          <li>
            Add the redirect URI <code>http://localhost</code> under “Mobile and desktop
            applications”.
          </li>
          <li>
            Add these delegated permissions:{' '}
            <code>{permissions.map(shortScope).join(', ') || 'none selected'}</code>.
          </li>
          <li>Ask an administrator to grant consent.</li>
          <li>Put the application (client) ID in this profile.</li>
        </ol>
        <p>Azure CLI, for the first two steps:</p>
        <pre className="code-block">{COMMAND}</pre>
        <Button size="small" onClick={() => void copy(COMMAND)}>
          Copy command
        </Button>
      </details>
      <details>
        <summary>Explain an error message</summary>
        <Textarea
          aria-label="Error message to explain"
          placeholder="Paste a sign-in or Work IQ error message"
          value={error}
          onChange={(_, data) => setError(data.value)}
          resize="vertical"
          style={{ width: '100%' }}
        />
        <div aria-live="polite">
          <ErrorExplanations text={error} />
          {stepUp && stepUp.scopes.length > 0 ? (
            <div className="env-row" style={{ marginTop: 8 }}>
              <Button size="small" appearance="primary" onClick={applyStepUpScopes}>
                Add step-up scopes ({stepUp.scopes.join(', ')}) to profile
              </Button>
            </div>
          ) : null}
          {error.trim() && explainError(error).length === 0 ? (
            <p>No rule matches this message.</p>
          ) : null}
        </div>
      </details>
    </div>
  );
}
