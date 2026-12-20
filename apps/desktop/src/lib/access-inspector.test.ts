import { describe, expect, it } from 'vitest';
import { defaultScopes, CHAT_API_SCOPES, SCOPE, ensureOidcScopes } from './scopes';
import {
  ACCESS_RULES,
  accessCounts,
  buildAccessReport,
  evaluateAccess,
  explainAccessMessage,
  missingSummary,
  requirementLabel,
} from './access-inspector';

function evaluation(scopes: readonly string[], ruleId: string) {
  return evaluateAccess(scopes).find((entry) => entry.rule.id === ruleId)!;
}

describe('permission inspector', () => {
  it('evaluates the default Work IQ profile without calling missing scopes present', () => {
    const evaluations = evaluateAccess(defaultScopes());
    expect(accessCounts(evaluations)).toEqual({ ready: 1, missing: 4, other: 3 });
    expect(evaluation(defaultScopes(), 'workiq-mcp-read').state).toBe('ready');
    expect(evaluation(defaultScopes(), 'workiq-mcp-ask').state).toBe('missing');
    expect(evaluation(defaultScopes(), 'workiq-mcp-ask').missing).toEqual(['WorkIQAgent.Ask']);
    expect(evaluation(defaultScopes(), 'workiq-rest-chat').missing).toEqual(['WorkIQAgent.Ask']);
    expect(evaluation(defaultScopes(), 'workiq-a2a').state).toBe('missing');
    expect(evaluation(defaultScopes(), 'workiq-mcp-write').missing).toEqual(['WorkIQ.Act']);
    expect(evaluation(defaultScopes(), 'graph-profile').state).toBe('other-resource');
  });

  it('uses any acceptable alternative and the Work IQ Act read equivalence', () => {
    const withAct = ensureOidcScopes([SCOPE.workiqAct]);
    expect(evaluation(withAct, 'workiq-mcp-read').state).toBe('ready');
    expect(evaluation(withAct, 'workiq-mcp-read').matchedOption).toEqual(['WorkIQ.Act']);
    expect(evaluation(withAct, 'workiq-mcp-write').state).toBe('ready');

    const retrievalByConnector = ensureOidcScopes([SCOPE.graphExternalItemRead]);
    expect(evaluation(retrievalByConnector, 'copilot-retrieval').state).toBe('ready');
    expect(evaluation(retrievalByConnector, 'copilot-retrieval').matchedOption).toEqual([
      'ExternalItem.Read.All',
    ]);
    const retrievalBySites = ensureOidcScopes([SCOPE.graphFilesRead, SCOPE.graphSitesRead]);
    expect(evaluation(retrievalBySites, 'copilot-retrieval').state).toBe('ready');
  });

  it('requires all seven chat permissions and reports the closest missing set', () => {
    const allChat = ensureOidcScopes([...CHAT_API_SCOPES]);
    expect(evaluation(allChat, 'copilot-chat').state).toBe('ready');
    expect(evaluation(allChat, 'copilot-retrieval').state).toBe('ready');

    const partial = ensureOidcScopes([SCOPE.mailRead, SCOPE.graphSitesRead]);
    const chat = evaluation(partial, 'copilot-chat');
    expect(chat.state).toBe('missing');
    expect(chat.missing).toHaveLength(5);
    expect(chat.missing).not.toContain('Mail.Read');
    expect(chat.missing).not.toContain('Sites.Read.All');
    expect(missingSummary(chat, 'graph')).toContain('Add ');
    expect(evaluation(allChat, 'graph-profile').missing).toEqual(['User.Read']);
  });

  it('describes a no-resource profile and keeps every rule requirement readable', () => {
    const empty = evaluateAccess([SCOPE.openid]);
    expect(empty.every((entry) => entry.state === 'no-resource')).toBe(true);
    expect(accessCounts(empty)).toEqual({ ready: 0, missing: 0, other: 8 });
    expect(ACCESS_RULES).toHaveLength(8);
    expect(new Set(ACCESS_RULES.map((rule) => rule.id)).size).toBe(8);
    expect(requirementLabel(ACCESS_RULES.find((rule) => rule.id === 'copilot-retrieval')!)).toBe(
      'Files.Read.All + Sites.Read.All  OR  ExternalItem.Read.All',
    );
    expect(missingSummary(evaluation(defaultScopes(), 'graph-profile'), 'workiq')).toContain(
      'This profile targets Work IQ',
    );
  });

  it('builds a sanitized local report with states and no credential fields', () => {
    const report = buildAccessReport(
      {
        id: 'profile_1',
        name: 'Work IQ test',
        tenant: 'contoso.example',
        clientId: '11111111-1111-1111-1111-111111111111',
        scopes: defaultScopes(),
        createdAt: '2026-12-20T00:00:00.000Z',
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
      '2026-12-20T02:00:00.000Z',
    );
    expect(report.kind).toBe('workiq-studio.permission-inspector');
    expect(report.activeResource).toBe('workiq');
    expect(report.rules).toHaveLength(8);
    expect(report.rules.find((rule) => rule.id === 'workiq-mcp-ask')?.state).toBe('missing');
    expect(report.caveat).toContain('does not inspect tokens or consent grants');
    expect(JSON.stringify(report)).not.toMatch(/accessToken|refreshToken|clientSecret/);
  });

  it('explains known AADSTS, generic 403 and 401 messages without pretending certainty', () => {
    const aadsts = explainAccessMessage('AADSTS65001: The user or administrator has not consented');
    expect(aadsts.map((entry) => entry.code)).toContain('AADSTS65001');
    const forbidden = explainAccessMessage(
      'HTTP 403 Authorization_RequestDenied: Insufficient privileges',
    );
    expect(forbidden.map((entry) => entry.code)).toContain('http-403');
    expect(forbidden.find((entry) => entry.code === 'http-403')?.cause).toContain(
      'not only a missing permission',
    );
    expect(explainAccessMessage('HTTP 401 Unauthenticated').map((entry) => entry.code)).toContain(
      'http-401',
    );
    expect(explainAccessMessage('permission issue').map((entry) => entry.code)).toContain(
      'scope-consent',
    );
    expect(explainAccessMessage('   ')).toEqual([]);
    expect(explainAccessMessage('unrelated prose')).toEqual([]);
  });
});
