import { useState } from 'react';
import { Button, Select, Textarea } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  ArrowRight16Regular,
  Copy20Regular,
  Info20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { useAppStore } from '@/app/store';
import { navigate } from '@/app/routes';
import { copyText, downloadText } from '@/lib/download';
import { activeResource, shortScope } from '@/lib/scopes';
import {
  ACCESS_RULES,
  accessCounts,
  buildAccessReport,
  diffTokenClaimsAgainstRules,
  evaluateAccess,
  explainAccessMessage,
  missingSummary,
  type AccessEvaluation,
  type AccessState,
  type LiveTokenDiff,
} from '@/lib/access-inspector';
import { desktop, isTauriRuntime } from '@/lib/ipc';
import { ensureOidcScopes } from '@/lib/scopes';
import { TokenClaims } from './TokenClaims';

function stateLabel(state: AccessState): string {
  switch (state) {
    case 'ready':
      return 'Scopes present';
    case 'missing':
      return 'Missing scopes';
    case 'other-resource':
      return 'Other resource';
    default:
      return 'No resource scope';
  }
}

function resourceLabel(resource: 'workiq' | 'graph' | 'fabriciq' | 'foundryiq' | null): string {
  if (resource === 'workiq') return 'Work IQ';
  if (resource === 'graph') return 'Microsoft Graph';
  if (resource === 'fabriciq') return 'Fabric IQ';
  if (resource === 'foundryiq') return 'Foundry IQ';
  return 'Mixed, missing or unsupported resource';
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'profile'
  );
}

function EvaluationCard({
  evaluation,
  resource,
  liveDiff,
}: {
  evaluation: AccessEvaluation;
  resource: 'workiq' | 'graph' | 'fabriciq' | 'foundryiq' | null;
  liveDiff?: LiveTokenDiff;
}) {
  const { rule, state, matchedOption, missing } = evaluation;
  return (
    <article
      className={`access-rule access-rule--${state}`}
      aria-labelledby={`access-rule-${rule.id}-title`}
    >
      <div className="access-rule__top">
        <span className="access-rule__resource">
          {rule.resource === 'workiq' ? 'Work IQ' : 'Microsoft Graph'}
        </span>
        <span className={`access-state access-state--${state}`}>{stateLabel(state)}</span>
      </div>
      <h3 id={`access-rule-${rule.id}-title`}>{rule.name}</h3>
      <p className="access-rule__description">{rule.description}</p>

      <div className="access-requirement">
        <span className="access-requirement__label">Needs</span>
        <span className="access-requirement__options">
          {rule.requirement.map((option, index) => (
            <span key={option.join('|')}>
              {index > 0 ? <em>or</em> : null}
              <code>{option.join(' + ')}</code>
            </span>
          ))}
        </span>
      </div>

      <p className="access-rule__outcome">
        {missingSummary(
          evaluation,
          resource === 'workiq' || resource === 'graph' ? resource : null,
        )}
      </p>
      {liveDiff ? (
        <p className="field-help" style={{ marginTop: 4 }}>
          <strong>
            {liveDiff.status === 'verified'
              ? 'Live JWT verified:'
              : liveDiff.status === 'audience-mismatch'
                ? 'Live JWT audience mismatch:'
                : 'Missing in live JWT:'}
          </strong>{' '}
          {liveDiff.detail}
        </p>
      ) : null}
      {state === 'ready' && matchedOption ? (
        <p className="access-rule__satisfied">
          Satisfied by {matchedOption.map((scope) => shortScope(scope)).join(' + ')}. Consent, a
          license, tenant enablement and server policy are separate checks.
        </p>
      ) : null}
      {state === 'missing' && missing ? (
        <p className="access-rule__missing">
          Closest alternative is missing {missing.length} scope{missing.length === 1 ? '' : 's'}:{' '}
          {missing.map((scope) => (
            <code key={scope}>{scope}</code>
          ))}
        </p>
      ) : null}
      <p className="access-rule__note">{rule.note}</p>
      {rule.route ? (
        <Button
          appearance="subtle"
          size="small"
          icon={<ArrowRight16Regular />}
          onClick={() => navigate(rule.route!)}
        >
          {rule.routeLabel}
        </Button>
      ) : null}
    </article>
  );
}

export function AccessInspectorPage() {
  const profiles = useAppStore((state) => state.profiles);
  const addToast = useAppStore((state) => state.addToast);
  const chosenProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setChosenProfileId = (activeProfileId: string) => updateSettings({ activeProfileId });
  const [errorText, setErrorText] = useState('');
  const [liveDiffs, setLiveDiffs] = useState<Record<string, LiveTokenDiff>>({});
  const [liveDiffStatus, setLiveDiffStatus] = useState('');

  const selected =
    profiles.find((profile) => profile.id === chosenProfileId) ?? profiles[0] ?? null;
  const evaluations = selected ? evaluateAccess(selected.scopes) : [];
  const resource = selected ? activeResource(selected.scopes) : null;
  const counts = selected ? accessCounts(evaluations) : null;
  const hints = explainAccessMessage(errorText);

  const reportText = () =>
    selected ? JSON.stringify(buildAccessReport(selected, new Date().toISOString()), null, 2) : '';

  const copyReport = async () => {
    if (!selected) return;
    const copied = await copyText(reportText());
    addToast(
      copied
        ? { tone: 'success', title: 'Permission report copied' }
        : { tone: 'warning', title: 'Could not copy the report' },
    );
  };

  const downloadReport = () => {
    if (!selected) return;
    downloadText(`workiq-permission-report-${slug(selected.name)}.json`, reportText());
  };

  if (!selected) {
    return (
      <div className="page-scroll" tabIndex={0}>
        <div className="page-inner access-page">
          <header className="page-header">
            <div>
              <h1>Permission inspector</h1>
              <p className="page-subtitle">
                Compare a connection profile’s configured scopes with what each surface needs. This
                reads local profile metadata only — it never contacts a tenant.
              </p>
            </div>
            <div className="page-actions">
              <Button
                appearance="primary"
                icon={<ArrowRight16Regular />}
                onClick={() => navigate('connections')}
              >
                Open Connections
              </Button>
            </div>
          </header>
          <div className="callout callout--info access-warning">
            <Info20Regular aria-hidden="true" />
            <span>
              No profiles yet. Create a Work IQ or Microsoft Graph profile in Connections first;
              this page can only evaluate scopes that exist on a profile. In the meantime, you can
              browse documented surface scope requirements or diagnose an access error below.
            </span>
          </div>

          <section className="access-rules" aria-labelledby="access-reference-heading">
            <div className="access-section-head">
              <span className="access-kicker">Reference requirements</span>
              <h2 id="access-reference-heading">Surface-by-surface scope requirements</h2>
              <p>
                Documented delegated permissions for each Work IQ and Microsoft Graph surface. Add a
                connection profile to evaluate your configured scopes against these rules.
              </p>
            </div>
            <div className="access-grid">
              {ACCESS_RULES.map((rule) => (
                <article
                  className="access-rule"
                  key={rule.id}
                  aria-labelledby={`access-ref-${rule.id}-title`}
                >
                  <div className="access-rule__top">
                    <span className="access-rule__resource">
                      {rule.resource === 'workiq' ? 'Work IQ' : 'Microsoft Graph'}
                    </span>
                    <span className="access-state access-state--no-resource">Needs profile</span>
                  </div>
                  <h3 id={`access-ref-${rule.id}-title`}>{rule.name}</h3>
                  <p className="access-rule__description">{rule.description}</p>
                  <div className="access-requirement">
                    <span className="access-requirement__label">Needs</span>
                    <span className="access-requirement__options">
                      {rule.requirement.map((option, index) => (
                        <span key={option.join('|')}>
                          {index > 0 ? <em>or</em> : null}
                          <code>{option.join(' + ')}</code>
                        </span>
                      ))}
                    </span>
                  </div>
                  <p className="access-rule__note">{rule.note}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="access-diagnose" aria-labelledby="access-empty-diagnose-heading">
            <div className="access-section-head">
              <span className="access-kicker">When a request is refused</span>
              <h2 id="access-empty-diagnose-heading">Explain an access error</h2>
              <p>
                Paste the error text or status you received. Studio matches local rules: an HTTP 403
                or 401 is not by itself proof of a missing scope.
              </p>
            </div>
            <div className="form-field access-error-field">
              <label className="field-label" htmlFor="access-error">
                Error message or status
              </label>
              <Textarea
                id="access-error"
                value={errorText}
                rows={3}
                resize="vertical"
                placeholder="For example: AADSTS65001: The user or administrator has not consented… or HTTP 403 Authorization_RequestDenied"
                onChange={(_, data) => setErrorText(data.value.slice(0, 8_000))}
              />
              <p className="field-help">
                Text stays local. This is advice, not a tenant diagnosis. Never paste a token or
                client secret.
              </p>
            </div>
            {hints.length > 0 ? (
              <ul className="access-hints" aria-label="Access error explanations">
                {hints.map((hint) => (
                  <li key={hint.code}>
                    <code>{hint.code}</code>
                    <div>
                      <p>{hint.cause}</p>
                      <p>
                        <strong>Next:</strong> {hint.fix}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner access-page">
        <header className="page-header">
          <div>
            <h1>Permission inspector</h1>
            <p className="page-subtitle">
              Compare a connection profile’s configured scopes with what each surface needs. The
              checklist is derived from those saved scopes; it is not a consent receipt.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              size="small"
              icon={<Copy20Regular />}
              onClick={() => void copyReport()}
            >
              Copy report
            </Button>
            <Button
              appearance="secondary"
              size="small"
              icon={<ArrowDownload20Regular />}
              onClick={downloadReport}
            >
              Download report
            </Button>
          </div>
        </header>

        <div className="callout callout--warning access-warning">
          <Warning20Regular aria-hidden="true" />
          <span>
            <strong>Scopes on this page are not proof of access.</strong> Studio can read only the
            scopes saved in the profile. It cannot see the user’s live consent grants, licensing or
            billing, tenant enablement, service-side policy, or which tools a server currently
            offers. A “scopes present” row means the saved profile has the scopes this guide
            expects, not that a call will succeed. Read-only mode and approvals still apply.
          </span>
        </div>

        <section className="access-profile" aria-labelledby="access-profile-heading">
          <div className="access-profile__field">
            <label className="field-label" htmlFor="access-profile">
              Profile
            </label>
            <Select
              id="access-profile"
              value={selected.id}
              onChange={(_, data) => setChosenProfileId(data.value)}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} — {resourceLabel(activeResource(profile.scopes))}
                </option>
              ))}
            </Select>
          </div>
          <div className="access-profile__facts">
            <div>
              <span className="access-fact__label">Resource</span>
              <span>{resourceLabel(resource)}</span>
            </div>
            <div>
              <span className="access-fact__label">Tenant</span>
              <span>{selected.tenant}</span>
            </div>
            <div>
              <span className="access-fact__label">Scopes stored</span>
              <span>{selected.scopes.length}</span>
            </div>
          </div>
          <div className="access-scopes" aria-label="Scopes configured on this profile">
            {selected.scopes.map((scope) => (
              <code key={scope}>{shortScope(scope)}</code>
            ))}
          </div>
          {counts ? (
            <p className="access-counts" role="status">
              {counts.ready} scope set{counts.ready === 1 ? '' : 's'} present · {counts.missing}{' '}
              missing gap{counts.missing === 1 ? '' : 's'} · {counts.other} not evaluated for this
              profile’s resource
            </p>
          ) : null}
          <Button appearance="subtle" size="small" onClick={() => navigate('connections')}>
            Edit profiles in Connections
          </Button>
        </section>

        <TokenClaims profile={selected} />
        {isTauriRuntime() ? (
          <div className="env-row" style={{ marginBottom: 12 }}>
            <Button
              size="small"
              appearance="secondary"
              onClick={() => {
                setLiveDiffStatus('');
                void desktop
                  .authClaims({
                    profileId: selected.id,
                    clientId: selected.clientId,
                    tenant: selected.tenant,
                    scopes: ensureOidcScopes(selected.scopes),
                  })
                  .then((claims) => {
                    setLiveDiffs(diffTokenClaimsAgainstRules(claims, evaluations));
                    setLiveDiffStatus(
                      'Cross-checked decoded live JWT claims against each rule below.',
                    );
                  })
                  .catch(() => {
                    setLiveDiffs({});
                    setLiveDiffStatus(
                      'No cached live access token for this profile yet. Sign in first.',
                    );
                  });
              }}
            >
              Diff live JWT claims against rules
            </Button>
            {liveDiffStatus ? <span className="field-help">{liveDiffStatus}</span> : null}
          </div>
        ) : null}

        <section className="access-rules" aria-labelledby="access-rules-heading">
          <div className="access-section-head">
            <span className="access-kicker">What this profile can ask for</span>
            <h2 id="access-rules-heading">Surface-by-surface scope requirements</h2>
            <p>
              Each card shows one documented requirement and identifies which alternative is
              closest. Requirements are the reviewed Microsoft Learn constraints, not a live schema
              or entitlement check.
            </p>
          </div>
          <div className="access-grid">
            {evaluations.map((evaluation) => (
              <EvaluationCard
                evaluation={evaluation}
                resource={resource}
                liveDiff={liveDiffs[evaluation.rule.id]}
                key={evaluation.rule.id}
              />
            ))}
          </div>
        </section>

        <section className="access-diagnose" aria-labelledby="access-diagnose-heading">
          <div className="access-section-head">
            <span className="access-kicker">When a request is refused</span>
            <h2 id="access-diagnose-heading">Explain an access error</h2>
            <p>
              Paste the error text or status you received. Studio matches local rules: an HTTP 403
              or 401 is not by itself proof of a missing scope.
            </p>
          </div>
          <div className="form-field access-error-field">
            <label className="field-label" htmlFor="access-error">
              Error message or status
            </label>
            <Textarea
              id="access-error"
              value={errorText}
              rows={3}
              resize="vertical"
              placeholder="For example: AADSTS65001: The user or administrator has not consented… or HTTP 403 Authorization_RequestDenied"
              onChange={(_, data) => setErrorText(data.value.slice(0, 8_000))}
            />
            <p className="field-help">
              Text stays local. This is advice, not a tenant diagnosis. Never paste a token or
              client secret.
            </p>
          </div>
          {errorText.trim() && hints.length === 0 ? (
            <div className="callout callout--info" role="status">
              <Info20Regular aria-hidden="true" />
              <span>
                No known rule matched that text. Check the HTTP status, request id, error code and
                the surface’s permission row above; 401 is usually sign-in or audience, while 403
                may be consent, license, enablement or policy.
              </span>
            </div>
          ) : null}
          {hints.length > 0 ? (
            <ul className="access-hints" aria-label="Access error explanations">
              {hints.map((hint) => (
                <li key={hint.code}>
                  <code>{hint.code}</code>
                  <div>
                    <p>{hint.cause}</p>
                    <p>
                      <strong>Next:</strong> {hint.fix}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <p className="access-footnote">
          For live sign-in, consent and server evidence use Connections → Test connection. For the
          complete contract comparison see{' '}
          <button
            type="button"
            className="access-inline-link"
            onClick={() => navigate('protocol-contracts')}
          >
            Protocol contracts
          </button>
          .
        </p>
      </div>
    </div>
  );
}
