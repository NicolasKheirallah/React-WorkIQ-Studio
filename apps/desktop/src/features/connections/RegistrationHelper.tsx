import { useState } from 'react';
import { Button, Textarea } from '@fluentui/react-components';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { ErrorExplanations } from '@/components/ErrorExplanations';
import { copyText } from '@/lib/download';
import { explainError } from '@/lib/explain-error';
import { scopeResource, shortScope } from '@/lib/scopes';

const COMMAND =
  'az ad app create --display-name "WorkIQ Studio" --sign-in-audience AzureADMyOrg --public-client-redirect-uris http://localhost --is-fallback-public-client true';

/** How to register the app, and a place to paste a sign-in error. */
export function RegistrationHelper({ profile }: { profile: ConnectionProfile }) {
  const addToast = useAppStore((state) => state.addToast);
  const [error, setError] = useState('');
  const permissions = profile.scopes.filter((scope) => scopeResource(scope) !== 'oidc');

  const copy = async () => {
    const ok = await copyText(COMMAND);
    addToast({
      tone: ok ? 'success' : 'error',
      title: ok ? 'Command copied' : 'Clipboard unavailable',
    });
  };

  return (
    <div className="connection-status-card">
      <h3 className="connection-status-card__label">Help with setup and sign-in</h3>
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
        <Button size="small" onClick={() => void copy()}>
          Copy command
        </Button>
      </details>
      <details>
        <summary>Explain an error message</summary>
        <Textarea
          aria-label="Error message to explain"
          placeholder="Paste a message containing an AADSTS code"
          value={error}
          onChange={(_, data) => setError(data.value)}
          resize="vertical"
          style={{ width: '100%' }}
        />
        <div aria-live="polite">
          <ErrorExplanations text={error} />
          {error.trim() && explainError(error).length === 0 ? (
            <p>No rule matches this message.</p>
          ) : null}
        </div>
      </details>
    </div>
  );
}
