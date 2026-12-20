import { useState } from 'react';
import { Textarea } from '@fluentui/react-components';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { readAgentCard, type AgentCard } from '@/lib/agent-card';

export function AgentCardViewer() {
  const [source, setSource] = useState('');
  let card: AgentCard | null = null;
  let problem = '';
  if (source.trim()) {
    try {
      card = readAgentCard(source);
    } catch (error) {
      problem =
        error instanceof SyntaxError ? 'That is not valid JSON.' : (error as Error).message;
    }
  }

  return (
    <details className="evaluation">
      <summary>Read an A2A agent card</summary>
      <p className="field-help">
        Paste the JSON from an agent’s <code>/.well-known/agent-card.json</code>. It is read here
        and nothing is fetched or sent. Sending A2A messages is not supported yet.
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
        </>
      ) : null}
    </details>
  );
}
