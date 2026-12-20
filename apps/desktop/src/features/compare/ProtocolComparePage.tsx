import { useState } from 'react';
import { Button } from '@fluentui/react-components';
import {
  ArrowRight16Regular,
  Info20Regular,
  Open16Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { navigate } from '@/app/routes';
import { openExternalUrl } from '@/lib/ipc';
import {
  COMPARE_USE_CASES,
  findProtocolEntry,
  NAMING_TRAPS,
  PROTOCOL_ENTRIES,
  type ProtocolEntry,
} from '@/lib/protocol-compare';

function coverageLabel(entry: ProtocolEntry): string {
  return entry.coverage === 'planned' ? 'PLANNED' : 'WIRED IN PART · UNVERIFIED';
}

function CoverageBadge({ entry }: { entry: ProtocolEntry }) {
  return (
    <span className={`compare-coverage compare-coverage--${entry.coverage}`}>
      {coverageLabel(entry)}
    </span>
  );
}

function ProtocolCard({ entry }: { entry: ProtocolEntry }) {
  const headingId = `compare-${entry.id}-title`;
  return (
    <article
      className="compare-card"
      id={`compare-${entry.id}`}
      aria-labelledby={headingId}
      tabIndex={-1}
    >
      <div className="compare-card__top">
        <span className="compare-family">{entry.family}</span>
        <CoverageBadge entry={entry} />
      </div>
      <h3 id={headingId}>{entry.name}</h3>
      <p className="compare-protocol">{entry.protocol}</p>
      <p className="compare-coverage-note">{entry.coverageNote}</p>

      <dl className="compare-facts">
        <div>
          <dt>Auth resource</dt>
          <dd>{entry.scopeResource}</dd>
        </div>
        <div>
          <dt>Delegated permissions</dt>
          <dd>
            <span className="compare-scope-list">
              {entry.scopes.map((scope) => (
                <code key={scope}>{scope}</code>
              ))}
            </span>
            <span className="compare-fact-note">{entry.authNote}</span>
          </dd>
        </div>
        <div>
          <dt>Request</dt>
          <dd>{entry.request}</dd>
        </div>
        <div>
          <dt>Response</dt>
          <dd>{entry.response}</dd>
        </div>
        <div>
          <dt>Streaming</dt>
          <dd>{entry.stream}</dd>
        </div>
        <div>
          <dt>State</dt>
          <dd>{entry.state}</dd>
        </div>
        <div>
          <dt>Limits and cautions</dt>
          <dd>{entry.limits}</dd>
        </div>
        <div>
          <dt>Use it for</dt>
          <dd>{entry.bestFor}</dd>
        </div>
        <div>
          <dt>Not for</dt>
          <dd>{entry.notFor}</dd>
        </div>
      </dl>

      <div className="compare-card__foot">
        {entry.route ? (
          <Button
            appearance="secondary"
            size="small"
            icon={<ArrowRight16Regular />}
            onClick={() => navigate(entry.route!)}
          >
            {entry.routeLabel ?? 'Open the relevant playground'}
          </Button>
        ) : null}
        <span className="compare-sources">
          {entry.sources.map((source) => (
            <button
              key={source.url}
              type="button"
              className="compare-source-link"
              onClick={() => openExternalUrl(source.url)}
            >
              {source.label}
              <Open16Regular aria-hidden="true" />
            </button>
          ))}
        </span>
      </div>
    </article>
  );
}

export function ProtocolComparePage() {
  const [useCaseId, setUseCaseId] = useState(COMPARE_USE_CASES[0]!.id);
  const useCase = COMPARE_USE_CASES.find((item) => item.id === useCaseId) ?? COMPARE_USE_CASES[0]!;

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner compare-page">
        <header className="page-header">
          <div>
            <h1>Protocol contracts</h1>
            <p className="page-subtitle">
              Seven surfaces can reach Microsoft 365 work data. They are not seven interchangeable
              ways to call the same thing. Compare their contracts, permissions and limits before
              moving a request from one to another.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              size="small"
              icon={<ArrowRight16Regular />}
              onClick={() => navigate('compare')}
            >
              Open Compare surfaces
            </Button>
            <span className="compare-snapshot">Research snapshot · 2026-12-20</span>
          </div>
        </header>

        <div className="callout callout--warning compare-warning">
          <Warning20Regular aria-hidden="true" />
          <span>
            <strong>Nothing here is a universal Copilot API.</strong> A response from one surface
            does not prove another route, token or permission works. This page is a documentation
            comparison, makes no network calls and does not claim any live call succeeded.
          </span>
        </div>

        <section className="compare-guide" aria-labelledby="compare-guide-heading">
          <div className="compare-guide__intro">
            <span className="compare-section-kicker">Start with the task</span>
            <h2 id="compare-guide-heading">What are you trying to do?</h2>
            <p>
              Pick an outcome. Studio shows the surfaces that fit and the semantic trap that most
              often catches a request being copied between them.
            </p>
            <div className="compare-use-case">
              <label className="field-label" htmlFor="compare-use-case">
                Outcome
              </label>
              <select
                id="compare-use-case"
                className="native-select"
                value={useCase.id}
                onChange={(event) => setUseCaseId(event.target.value)}
              >
                {COMPARE_USE_CASES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div
            className="callout callout--info compare-guide__answer"
            role="status"
            aria-live="polite"
          >
            <Info20Regular aria-hidden="true" />
            <div>
              <p>{useCase.detail}</p>
              <ol className="compare-starts">
                {useCase.starts.map((id) => {
                  const entry = findProtocolEntry(id);
                  if (!entry) return null;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className="compare-jump"
                        onClick={() => {
                          const target = document.getElementById(`compare-${entry.id}`);
                          target?.scrollIntoView({ block: 'start' });
                          target?.focus();
                        }}
                      >
                        {entry.name}
                      </button>
                      <span>{entry.protocol}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="compare-guide__caution">{useCase.caution}</p>
            </div>
          </div>
        </section>

        <section className="compare-matrix" aria-labelledby="compare-matrix-heading">
          <div className="compare-section-head">
            <span className="compare-section-kicker">The whole contract, not just the URL</span>
            <h2 id="compare-matrix-heading">Seven surfaces, side by side</h2>
            <p>
              Each card states what Studio actually wired and what remains planned. A read-only or
              partially wired surface is never shown as production-ready.
            </p>
          </div>
          <div className="compare-grid">
            {PROTOCOL_ENTRIES.map((entry) => (
              <ProtocolCard entry={entry} key={entry.id} />
            ))}
          </div>
        </section>

        <section className="compare-traps-section" aria-labelledby="compare-traps-heading">
          <div className="compare-section-head">
            <span className="compare-section-kicker">Names that lie</span>
            <h2 id="compare-traps-heading">Five collisions to keep visible</h2>
            <p>
              Copying a request or a scope between these names can produce a 401/403, an invalid
              body or a confident but wrong interpretation of the response.
            </p>
          </div>
          <ul className="compare-traps">
            {NAMING_TRAPS.map((trap, index) => (
              <li className="compare-trap" key={trap.title}>
                <span className="compare-trap__index">{String(index + 1).padStart(2, '0')}</span>
                <h3>{trap.title}</h3>
                <p>{trap.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <p className="compare-footnote">
          Contracts are summarised from Microsoft Learn and the cited research in this repository.
          The underlying APIs are changing: re-check the live tool schema, agent card and API
          documentation before building against a detail. A successful sign-in and tenant
          verification have not been performed here.
        </p>
      </div>
    </div>
  );
}
