import { useState } from 'react';
import { Button, Textarea } from '@fluentui/react-components';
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
  accessCounts,
  buildAccessReport,
  evaluateAccess,
  explainAccessMessage,
  missingSummary,
  type AccessEvaluation,
  type AccessState,
} from '@/lib/access-inspector';
import { TokenClaims } from './TokenClaims';

function stateLabel(state: AccessState): string {
  switch (state) {
    case 'ready':
      return 'SCOPES PRESENT';
    case 'missing':
      return 'MISSING SCOPES';
    case 'other-resource':
      return 'OTHER RESOURCE';
    default:
      return 'NO RESOURCE SCOPE';
  }
}

function resourceLabel(resource: 'workiq' | 'graph' | null): string {
  if (resource === 'workiq') return 'Work IQ';
  if (resource === 'graph') return 'Microsoft Graph';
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
}: {
  evaluation: AccessEvaluation;
  resource: 'workiq' | 'graph' | null;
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

      <p className="access-rule__outcome">{missingSummary(evaluation, resource)}</p>
      {state === 'ready' && matchedOption ? (
        <p className="access-rule__satisfied">
          Satisfied by {matchedOption.map((scope) => shortScope(scope)).join(' + ')}. Consent, a
          licence, tenant enablement and server policy are separate checks.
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
          </header>
          <div className="callout callout--info">
            <Info20Regular aria-hidden="true" />
            <span>
              No profiles yet. Create a Work IQ or Microsoft Graph profile in Connections first;
              this page can only evaluate scopes that exist on a profile.
            </span>
          </div>
          <Button
            appearance="primary"
            icon={<ArrowRight16Regular />}
            onClick={() => navigate('connections')}
          >
            Open Connections
          </Button>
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
            <select
              id="access-profile"
              className="native-select"
              value={selected.id}
              onChange={(event) => setChosenProfileId(event.target.value)}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} — {resourceLabel(activeResource(profile.scopes))}
                </option>
              ))}
            </select>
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
                may be consent, licence, enablement or policy.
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
