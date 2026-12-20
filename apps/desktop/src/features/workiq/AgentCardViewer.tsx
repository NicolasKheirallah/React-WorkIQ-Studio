import { useState } from 'react';
import { Button, Textarea } from '@fluentui/react-components';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import {
  readAgentCard,
  verifyAgentCardSignature,
  type AgentCard,
  type JwsVerificationResult,
} from '@/lib/agent-card';

export function AgentCardViewer() {
  const [source, setSource] = useState('');
  const [jwk, setJwk] = useState('');
  const [verifyResult, setVerifyResult] = useState<JwsVerificationResult | null>(null);
  let card: AgentCard | null = null;
  let problem = '';
  if (source.trim()) {
    try {
      card = readAgentCard(source);
    } catch (error) {
      problem = error instanceof SyntaxError ? 'That is not valid JSON.' : (error as Error).message;
    }
  }

  return (
    <details className="page-extra evaluation">
      <summary>Read &amp; verify an A2A agent card</summary>
      <p className="field-help">
        Paste the JSON from an agent’s <code>/.well-known/agent-card.json</code>. It is parsed
        locally and nothing is fetched or sent. Optionally supply a public JWK to verify RFC 7515
        JWS signatures.
      </p>
      <Textarea
        aria-label="Agent card JSON"
        rows={4}
        value={source}
        onChange={(_, data) => setSource(data.value.slice(0, 200_000))}
        style={{ width: '100%' }}
      />
      <div role="status">{problem}</div>
      {card ? (
        <>
          <UntrustedNotice content={card} />
          <h3>{card.name || 'Unnamed agent'}</h3>
          <p>{card.description}</p>
          <p>
            Card shape {card.dialect} · version {card.version || 'not stated'} · capabilities:{' '}
            {card.capabilities.join(', ') || 'none declared'} · sign-in:{' '}
            {card.auth.join(', ') || 'none declared'}
          </p>
          <table className="check-table">
            <thead>
              <tr>
                <th scope="col">Interface</th>
                <th scope="col">Binding</th>
                <th scope="col">Protocol</th>
              </tr>
            </thead>
            <tbody>
              {card.interfaces.map((entry) => (
                <tr key={`${entry.url} ${entry.binding}`}>
                  <td>
                    <code>{entry.url}</code>
                  </td>
                  <td>{entry.binding}</td>
                  <td>{entry.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {card.skills.length > 0 ? (
            <ul>
              {card.skills.map((skill, index) => (
                <li key={index}>
                  <strong>{skill.name}</strong> {skill.description}
                </li>
              ))}
            </ul>
          ) : null}
          {card.warnings.length > 0 ? (
            <ul className="error-explanations">
              {card.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          {card.signaturesCount > 0 ? (
            <div style={{ marginTop: 10 }}>
              <label className="field-label" htmlFor="agent-card-jwk">
                Public JWK for RFC 7515 JWS verification ({card.signaturesCount} signature
                {card.signaturesCount === 1 ? '' : 's'} present)
              </label>
              <Textarea
                id="agent-card-jwk"
                rows={3}
                value={jwk}
                onChange={(_, data) => {
                  setJwk(data.value);
                  setVerifyResult(null);
                }}
                placeholder='{"kty":"EC","crv":"P-256","x":"...","y":"..."}'
                style={{ width: '100%' }}
              />
              <Button
                size="small"
                appearance="secondary"
                disabled={!jwk.trim()}
                onClick={() => void verifyAgentCardSignature(source, jwk).then(setVerifyResult)}
                style={{ marginTop: 6 }}
              >
                Verify JWS signature
              </Button>
              {verifyResult ? (
                <p role="status" className="field-help" style={{ marginTop: 6 }}>
                  <strong>{verifyResult.valid ? 'Verified:' : 'Not verified:'}</strong>{' '}
                  {verifyResult.message}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </details>
  );
}
