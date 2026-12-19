import { describe, expect, it } from 'vitest';
import { classifyTool, evaluateInvocation, hasAmbiguousWriteRisk } from './policy';

describe('tool classification policy', () => {
  it.each([
    'retrieve',
    'fetch',
    'fetch_blob',
    'list_agents',
    'get_schema',
    'search_paths',
    'call_function',
  ])('treats Work IQ read tool %s as read', (name) => {
    const profile = classifyTool({ name });
    expect(profile.access).toBe('read');
    expect(profile.requiresApproval).toBe(false);
  });

  it('treats agent invocation (ask) conservatively as unclassified because its grant includes writes', () => {
    const profile = classifyTool({
      name: 'ask',
      annotations: { readOnlyHint: true, destructiveHint: false },
    });
    expect(profile.access).toBe('unclassified');
    expect(profile.requiresApproval).toBe(true);
  });

  it.each([
    'create_entity',
    'update_entity',
    'delete_entity',
    'do_action',
    'sendMail',
    'upsertItem',
    'resetQuota',
  ])('treats write-like tool %s as write', (name) => {
    const profile = classifyTool({ name });
    expect(profile.access).toBe('write');
    expect(profile.requiresApproval).toBe(true);
  });

  it('does not let a server readOnlyHint unclassify a write-looking name', () => {
    const profile = classifyTool({
      name: 'delete_entity',
      annotations: { readOnlyHint: true, destructiveHint: false },
    });
    expect(profile.access).toBe('write');
    expect(profile.requiresApproval).toBe(true);
  });

  it('treats destructiveHint as write even when readOnlyHint claims true', () => {
    const profile = classifyTool({
      name: 'fetch',
      annotations: { readOnlyHint: true, destructiveHint: true },
    });
    expect(profile.access).toBe('write');
    expect(profile.signals.join(' ')).toContain('destructiveHint');
  });

  it('does not trust readOnlyHint alone for an unknown tool', () => {
    const profile = classifyTool({ name: 'foobar', annotations: { readOnlyHint: true } });
    expect(profile.access).toBe('unclassified');
    expect(profile.requiresApproval).toBe(true);
  });

  it('marks unknown tools as approval-required', () => {
    const profile = classifyTool({ name: 'quantum_orbit' });
    expect(profile.access).toBe('unclassified');
    expect(hasAmbiguousWriteRisk(profile)).toBe(true);
  });
});

describe('invocation policy', () => {
  const writeProfile = classifyTool({ name: 'delete_entity' });
  const readProfile = classifyTool({ name: 'retrieve' });

  it('allows read tools in read-only mode', () => {
    expect(evaluateInvocation(readProfile, { readOnlyMode: true }).allowed).toBe(true);
  });

  it('blocks write tools in read-only mode even with a moot approval flag', () => {
    const decision = evaluateInvocation(writeProfile, {
      readOnlyMode: true,
      approvalGranted: true,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.requiresApproval).toBe(true);
  });

  it('requires explicit approval for writes when read-only mode is off', () => {
    expect(evaluateInvocation(writeProfile, { readOnlyMode: false }).allowed).toBe(false);
    expect(
      evaluateInvocation(writeProfile, { readOnlyMode: false, approvalGranted: true }).allowed,
    ).toBe(true);
  });
});
