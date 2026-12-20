import { describe, expect, it } from 'vitest';
import {
  activeResource,
  capabilityLabels,
  CHAT_API_SCOPES,
  defaultScopes,
  ensureOidcScopes,
  profileCapabilities,
  requiredWorkIqScopes,
  SCOPE,
  SCOPE_OPTIONS,
  scopeResource,
  scopeSelectionProblem,
  shortScope,
} from './scopes';

describe('connection-profile scope selection', () => {
  it('defaults to a Work IQ-only resource with OIDC scopes', () => {
    const scopes = defaultScopes();
    expect(scopes).toContain(SCOPE.workiqRead);
    expect(scopes).toContain('openid');
    expect(scopes).toContain('profile');
    expect(scopes).toContain('offline_access');
    expect(scopes).not.toContain('User.Read');
    expect(activeResource(scopes)).toBe('workiq');
    expect(scopeSelectionProblem(scopes)).toBeNull();
  });

  it('classifies Work IQ, Graph, OIDC and foreign resource scopes separately', () => {
    expect(scopeResource(SCOPE.workiqAsk)).toBe('workiq');
    expect(scopeResource('User.Read')).toBe('graph');
    expect(scopeResource('Files.Read.All')).toBe('graph');
    expect(scopeResource('openid')).toBe('oidc');
    expect(scopeResource('api://other.example/Read.All')).toBe('other');
    expect(scopeResource('https://graph.microsoft.com/User.Read')).toBe('other');
  });

  it('rejects mixed-resource scope selections with an actionable message', () => {
    const problem = scopeSelectionProblem([SCOPE.workiqRead, 'User.Read']);
    expect(problem).toContain('only one resource');
    expect(problem).toContain('separate profile');
    expect(activeResource([SCOPE.workiqRead, 'User.Read'])).toBeNull();
  });

  it('requires at least one resource scope and rejects unsupported resources', () => {
    expect(scopeSelectionProblem(['openid', 'profile', 'offline_access'])).toContain(
      'at least one',
    );
    expect(scopeSelectionProblem(['api://other.example/Read.All'])).toContain(
      'unsupported resource',
    );
    expect(scopeSelectionProblem([])).toContain('at least one');
  });

  it('accepts a single Graph resource with or without User.Read', () => {
    const graphScopes = ['Files.Read.All', 'Sites.Read.All'];
    expect(activeResource(graphScopes)).toBe('graph');
    expect(scopeSelectionProblem(graphScopes)).toBeNull();
    expect(scopeSelectionProblem([...graphScopes, 'openid', 'offline_access'])).toBeNull();
    expect(scopeSelectionProblem(['ExternalItem.Read.All'])).toBeNull();
  });

  it('derives capabilities without implying consent or live tool availability', () => {
    expect(profileCapabilities([SCOPE.workiqRead, SCOPE.workiqAsk])).toEqual({
      graph: false,
      copilotRetrieval: false,
      copilotChatApi: false,
      workIqRead: true,
      workIqAsk: true,
      workIqAct: false,
      workIqMcp: true,
    });
    // A single Graph retrieval permission is not enough: Files+Sites or ExternalItem is required.
    expect(profileCapabilities(['Files.Read.All']).copilotRetrieval).toBe(false);
    expect(profileCapabilities(['Files.Read.All', 'Sites.Read.All']).copilotRetrieval).toBe(true);
    expect(profileCapabilities(['ExternalItem.Read.All']).copilotRetrieval).toBe(true);
    expect(profileCapabilities([SCOPE.workiqAct]).workIqRead).toBe(true);
    expect(profileCapabilities([SCOPE.workiqAct]).workIqAct).toBe(true);
  });

  it('normalises OIDC scopes, shortens scope names, and isolates Work IQ scopes', () => {
    expect(ensureOidcScopes([SCOPE.workiqRead, SCOPE.workiqRead])).toEqual([
      'openid',
      'profile',
      'offline_access',
      SCOPE.workiqRead,
    ]);
    expect(shortScope(SCOPE.workiqAsk)).toBe('WorkIQAgent.Ask');
    expect(shortScope('User.Read')).toBe('User.Read');
    expect(
      requiredWorkIqScopes([SCOPE.workiqAsk, SCOPE.workiqRead, 'User.Read', 'Files.Read.All']),
    ).toEqual(['WorkIQAgent.Ask', 'WorkIQ.Read']);
    // Every selectable option belongs to exactly one supported resource, and only WorkIQ.Read is on by default.
    expect(new Set(SCOPE_OPTIONS.map((option) => option.resource))).toEqual(
      new Set(['workiq', 'graph', 'fabriciq', 'foundryiq']),
    );
    expect(SCOPE_OPTIONS.filter((option) => option.defaultOn).map((option) => option.id)).toEqual([
      SCOPE.workiqRead,
    ]);
  });

  it('requires every documented Chat API permission and makes each one selectable', () => {
    expect(CHAT_API_SCOPES).toHaveLength(7);
    for (const scope of CHAT_API_SCOPES) {
      expect(SCOPE_OPTIONS.some((option) => option.id === scope)).toBe(true);
    }
    expect(profileCapabilities([...CHAT_API_SCOPES]).copilotChatApi).toBe(true);
    expect(profileCapabilities(CHAT_API_SCOPES.slice(0, 6)).copilotChatApi).toBe(false);
    expect(profileCapabilities(['Chat.Read', 'User.Read']).copilotChatApi).toBe(false);
    expect(capabilityLabels([...CHAT_API_SCOPES])).toContain('Copilot Chat API (preview)');
    expect(CHAT_API_SCOPES).not.toContain('CopilotChat.Read');
  });
});
