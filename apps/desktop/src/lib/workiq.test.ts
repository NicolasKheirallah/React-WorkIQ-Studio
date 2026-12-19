import { describe, expect, it } from 'vitest';
import {
  applyRetrievalPreset,
  askDraftProblem,
  buildAskArguments,
  buildRetrieveArguments,
  conversationTitleFor,
  DEFAULT_ASK_DRAFT,
  DEFAULT_RETRIEVE_DRAFT,
  extractPathCatalog,
  extractSchemaText,
  isConversationRecord,
  matchingPresetId,
  readAskResult,
  retrievalDraftProblem,
  RETRIEVAL_PRESETS,
  toggleRetrievalCapability,
} from './workiq';

describe('Work IQ Explorer retrieve drafts', () => {
  it('matches presets, applies them, and marks manual edits as custom', () => {
    expect(matchingPresetId(DEFAULT_RETRIEVE_DRAFT)).toBe('all');
    const docs = applyRetrievalPreset(DEFAULT_RETRIEVE_DRAFT, 'documents');
    expect(docs.strategy).toBe('grounding');
    expect(docs.capabilities).toEqual(['OneDriveAndSharePoint']);
    expect(matchingPresetId(docs)).toBe('documents');
    const connectors = applyRetrievalPreset(DEFAULT_RETRIEVE_DRAFT, 'connectors');
    expect(connectors.strategy).toBe('copilot');
    expect(matchingPresetId(connectors)).toBe('connectors');
    const custom = toggleRetrievalCapability(docs, 'Email');
    expect(matchingPresetId(custom)).toBeNull();
    expect(custom.capabilities).toEqual(['OneDriveAndSharePoint', 'Email']);
    expect(toggleRetrievalCapability(custom, 'Email').capabilities).toEqual([
      'OneDriveAndSharePoint',
    ]);
    expect(RETRIEVAL_PRESETS.every((preset) => preset.label.length > 0)).toBe(true);
  });

  it('requires a query and rejects the documented agent/capability conflict', () => {
    expect(retrievalDraftProblem(DEFAULT_RETRIEVE_DRAFT)).toBeNull();
    expect(retrievalDraftProblem({ ...DEFAULT_RETRIEVE_DRAFT, query: '  ' })).toContain(
      'Enter a natural-language query',
    );
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVE_DRAFT,
        agentId: 'agent-1',
        capabilities: ['People'],
      }),
    ).toContain('Do not combine');
    expect(
      retrievalDraftProblem({ ...DEFAULT_RETRIEVE_DRAFT, agentId: 'agent-1', capabilities: [] }),
    ).toBeNull();
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVE_DRAFT,
        query: 'a'.repeat(4001),
      }),
    ).toContain('4,000');
  });

  it('builds optional arguments and omits an empty capability allow-list', () => {
    expect(buildRetrieveArguments(DEFAULT_RETRIEVE_DRAFT)).toEqual({
      query: DEFAULT_RETRIEVE_DRAFT.query,
      strategy: 'grounding',
    });
    const scoped = buildRetrieveArguments({
      ...DEFAULT_RETRIEVE_DRAFT,
      query: '  design access  ',
      strategy: 'copilot',
      capabilities: ['GraphConnectors', 'Email'],
      agentId: '  agent-123  ',
    });
    expect(scoped).toEqual({
      query: 'design access',
      strategy: 'copilot',
      capabilities: [{ name: 'GraphConnectors' }, { name: 'Email' }],
      agentId: 'agent-123',
    });
  });
});

describe('Work IQ Explorer ask drafts and responses', () => {
  it('validates questions/time zones and builds follow-up arguments', () => {
    expect(askDraftProblem(DEFAULT_ASK_DRAFT)).toBeNull();
    expect(askDraftProblem({ ...DEFAULT_ASK_DRAFT, question: ' ' })).toContain('Enter a question');
    expect(askDraftProblem({ ...DEFAULT_ASK_DRAFT, timeZone: 'Europe/Stockholm' })).toBeNull();
    expect(askDraftProblem({ ...DEFAULT_ASK_DRAFT, timeZone: 'Not/AZone' })).toContain(
      'not a recognised IANA time zone',
    );
    expect(buildAskArguments(DEFAULT_ASK_DRAFT, 'conv-1')).toEqual({
      question: DEFAULT_ASK_DRAFT.question,
      conversationId: 'conv-1',
    });
    expect(buildAskArguments({ question: '  follow up ', timeZone: ' Europe/Stockholm ' })).toEqual(
      { question: 'follow up', timeZone: 'Europe/Stockholm' },
    );
  });

  it('reads the documented JSON ask text block and falls back to plain text without inventing IDs', () => {
    const structured = readAskResult({
      content: [
        {
          type: 'text',
          text: '{"response":"**Answer**","conversationId":"conv-42"}',
        },
      ],
    });
    expect(structured).toEqual({
      response: '**Answer**',
      conversationId: 'conv-42',
      structured: true,
    });
    expect(
      readAskResult({ content: [{ type: 'text', text: 'Plain answer with no JSON' }] }),
    ).toEqual({ response: 'Plain answer with no JSON', structured: false });
    expect(readAskResult({ content: [] })).toBeNull();
  });

  it('validates stored conversation records, including corrupt turns', () => {
    const valid = {
      id: 'c1',
      title: 'A conversation',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
      mode: 'demo',
      connectionLabel: 'Offline demo workspace',
      turns: [
        {
          id: 't1',
          question: 'What changed?',
          answer: 'A synthetic answer',
          timestamp: '2026-12-20T00:00:00.000Z',
          synthetic: true,
        },
      ],
    };
    expect(isConversationRecord(valid)).toBe(true);
    expect(isConversationRecord({ ...valid, turns: [{ id: 't1' }] })).toBe(false);
    expect(isConversationRecord({ ...valid, mode: 'other' })).toBe(false);
    expect(conversationTitleFor('  a\n  question\twith   spaces  ')).toBe(
      'a question with spaces',
    );
    expect(conversationTitleFor('a'.repeat(80))).toHaveLength(68);
  });
});

describe('Work IQ Explorer discovery helpers', () => {
  it('extracts, merges and de-duplicates search_paths results', () => {
    expect(
      extractPathCatalog({
        structuredContent: {
          paths: [
            { path: '/me/messages', operations: ['fetch', 'create'] },
            { path: '/me/messages', operations: ['fetch', 'update'] },
            { path: '/me/events', operations: ['fetch'] },
            { path: '', operations: ['fetch'] },
            { operations: ['fetch'] },
          ],
        },
      }),
    ).toEqual([
      { path: '/me/events', operations: ['fetch'] },
      { path: '/me/messages', operations: ['fetch', 'create', 'update'] },
    ]);
    expect(extractPathCatalog(null)).toEqual([]);
    expect(
      extractPathCatalog({
        content: [{ type: 'text', text: '{"paths":[{"path":"/me/chats","operations":"bad"}]}' }],
      }),
    ).toEqual([{ path: '/me/chats', operations: [] }]);
  });

  it('pretty-prints JSON schema text and leaves TypeScript definitions as text', () => {
    expect(
      extractSchemaText({ content: [{ type: 'text', text: '{"type":"object"}' }] }),
    ).toEqual({ text: '{\n  "type": "object"\n}', format: 'json' });
    expect(
      extractSchemaText({
        structuredContent: { properties: { subject: { type: 'string' } } },
      }),
    ).toEqual({
      text: '{\n  "properties": {\n    "subject": {\n      "type": "string"\n    }\n  }\n}',
      format: 'json',
    });
    expect(
      extractSchemaText({
        content: [{ type: 'text', text: 'export interface Message { subject: string }' }],
      }),
    ).toMatchObject({ format: 'text' });
    expect(extractSchemaText({ content: [] })).toBeNull();
  });
});
