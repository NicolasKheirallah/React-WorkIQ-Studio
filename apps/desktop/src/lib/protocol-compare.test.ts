import { describe, expect, it } from 'vitest';
import {
  COMPARE_USE_CASES,
  findProtocolEntry,
  NAMING_TRAPS,
  PROTOCOL_ENTRIES,
} from './protocol-compare';

describe('protocol comparison data', () => {
  it('covers the seven distinct protocol surfaces with all comparison fields populated', () => {
    expect(PROTOCOL_ENTRIES).toHaveLength(7);
    expect(new Set(PROTOCOL_ENTRIES.map((entry) => entry.id)).size).toBe(7);
    for (const entry of PROTOCOL_ENTRIES) {
      for (const value of [
        entry.name,
        entry.family,
        entry.protocol,
        entry.coverageNote,
        entry.scopeResource,
        entry.authNote,
        entry.request,
        entry.response,
        entry.stream,
        entry.state,
        entry.limits,
        entry.bestFor,
        entry.notFor,
      ]) {
        expect(value.trim().length).toBeGreaterThan(10);
      }
      expect(entry.scopes.length).toBeGreaterThan(0);
      expect(entry.sources.length).toBeGreaterThan(0);
      for (const source of entry.sources) {
        expect(source.url).toMatch(/^https:\/\/learn\.microsoft\.com\//);
        expect(source.label.trim()).not.toBe('');
      }
    }
  });

  it('keeps the name traps and permissions materially different', () => {
    const rest = findProtocolEntry('workiq-rest-chat')!;
    const chat = findProtocolEntry('copilot-chat-api')!;
    const retrieval = findProtocolEntry('copilot-retrieval-api')!;
    const mcpRetrieve = findProtocolEntry('workiq-mcp-retrieve')!;

    expect(rest.scopes).toEqual(['WorkIQAgent.Ask']);
    expect(chat.scopes).toHaveLength(7);
    expect(chat.scopes).toContain('Chat.Read');
    expect(chat.scopes).not.toContain('CopilotChat.Read');
    expect(chat.scopeResource).toContain('graph.microsoft.com');
    expect(rest.scopeResource).toContain('api://workiq.svc.cloud.microsoft');
    expect(chat.protocol).toContain('beta');
    expect(retrieval.name).toBe('Copilot Retrieval API');
    expect(mcpRetrieve.name).toContain('MCP · retrieve');
    expect(NAMING_TRAPS.length).toBeGreaterThanOrEqual(4);
    expect(NAMING_TRAPS.map((trap) => trap.detail).join(' ')).toContain('CopilotChat.Read');
  });

  it('keeps every use-case recommendation pointing at a known surface', () => {
    expect(COMPARE_USE_CASES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(COMPARE_USE_CASES.map((useCase) => useCase.id)).size).toBe(
      COMPARE_USE_CASES.length,
    );
    for (const useCase of COMPARE_USE_CASES) {
      expect(useCase.starts.length).toBeGreaterThan(0);
      for (const id of useCase.starts) {
        expect(findProtocolEntry(id), `${useCase.id} -> ${id}`).toBeDefined();
      }
      expect(useCase.caution.length).toBeGreaterThan(20);
    }
  });

  it('does not advertise planned or local-only surfaces as complete', () => {
    const graph = findProtocolEntry('graph-resource')!;
    const a2a = findProtocolEntry('workiq-a2a')!;
    expect(graph.coverage).toBe('planned');
    expect(graph.coverageNote).toContain('still planned');
    expect(a2a.coverage).toBe('partial');
    expect(a2a.coverageNote).toContain('no A2A message');
    expect(PROTOCOL_ENTRIES.some((entry) => entry.coverageNote.includes('unverified'))).toBe(true);
  });
});
