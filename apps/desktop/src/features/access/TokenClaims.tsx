import { useState } from 'react';
import { Button } from '@fluentui/react-components';
import type { ConnectionProfile } from '@/app/store';
import { desktop, toApiError } from '@/lib/ipc';
import { authFor, isDesktop } from '@/lib/profile-auth';

const TIMES = ['iat', 'nbf', 'exp'];

function show(name: string, value: unknown): string {
  if (TIMES.includes(name) && typeof value === 'number') {
    return new Date(value * 1000).toLocaleString();
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** What the held access token says about itself. Rust leaves out the personal claims. */
export function TokenClaims({ profile }: { profile: ConnectionProfile }) {
  const [result, setResult] = useState<{
    profileId: string;
    claims?: Record<string, unknown>;
    problem?: string;
  } | null>(null);
  const shown = result?.profileId === profile.id ? result : null;

  const load = async () => {
    try {
      setResult({ profileId: profile.id, claims: await desktop.authClaims(authFor(profile)) });
    } catch (error) {
      setResult({ profileId: profile.id, problem: toApiError(error).message });
    }
  };

  return (
    <details className="page-extra">
      <summary>Token claims</summary>
      <p className="field-help">
        Read from the access token already held for this profile, for information only. Names,
        addresses and user identifiers are left out, and the token is never shown.
      </p>
      <Button size="small" disabled={!isDesktop()} onClick={() => void load()}>
        Show claims
      </Button>
      {shown?.problem ? <p role="status">{shown.problem}</p> : null}
      {shown?.claims ? (
        <dl className="mini-facts">
          {Object.entries(shown.claims).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{show(name, value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </details>
  );
}
