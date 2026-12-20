import { describe, expect, it } from 'vitest';
import {
  buildResponses,
  describeFrame,
  demoRead,
  parseElicitation,
  readPrompts,
  readResources,
} from './mcp-server';

const result = {
  resultType: 'input_required',
  requestState: 'abc',
  inputRequests: {
    confirm: {
      method: 'elicitation/create',
      params: {
        message: 'Which list?',
        requestedSchema: {
          type: 'object',
          properties: {
            list: { type: 'string', enum: ['a', 'b'] },
            count: { type: 'integer' },
            sure: { type: 'boolean' },
          },
          required: ['list'],
        },
      },
    },
  },
};

describe('elicitation', () => {
  it('reads the questions and types the answers', () => {
    const asked = parseElicitation(result)!;
    expect(asked.requestState).toBe('abc');
    expect(asked.questions[0]!.fields.map((field) => field.type)).toEqual([
      'string',
      'integer',
      'boolean',
    ]);
    const built = buildResponses(asked, { 'confirm.list': 'b', 'confirm.count': '3' }, 'accept');
    expect(built).toEqual({
      requestState: 'abc',
      inputResponses: {
        confirm: { action: 'accept', content: { list: 'b', count: 3, sure: false } },
      },
    });
    expect(() => buildResponses(asked, {}, 'accept')).toThrow('list');
    expect(buildResponses(asked, {}, 'decline').inputResponses).toEqual({
      confirm: { action: 'decline' },
    });
  });

  it('carries the task id and parses url-mode elicitation questions', () => {
    const asked = parseElicitation({ ...result, taskId: 'task-1' })!;
    expect(buildResponses(asked, {}, 'decline').taskId).toBe('task-1');
    const urlAsked = parseElicitation({
      inputRequests: {
        x: { method: 'elicitation/create', params: { mode: 'url', url: 'https://example.com' } },
      },
    });
    expect(urlAsked?.questions[0]).toMatchObject({ mode: 'url', url: 'https://example.com' });
  });

  it('gives up on a request it cannot show', () => {
    expect(
      parseElicitation({ inputRequests: { x: { method: 'sampling/createMessage' } } }),
    ).toBeNull();
  });
});

describe('server browsing', () => {
  it('reads listings and labels frames', () => {
    expect(readResources(demoRead('resources/list', {})).length).toBeGreaterThan(0);
    expect(readPrompts(demoRead('prompts/list', {}))[0]!.arguments[0]!.required).toBe(true);
    expect(
      describeFrame({
        atMs: 0,
        direction: 'http',
        message: { status: 429, elapsedMs: 4, headers: { 'retry-after': '30' } },
      }),
    ).toBe('HTTP 429 in 4 ms · retry after 30 s');
    expect(
      describeFrame({ atMs: 0, direction: 'out', message: { method: 'tools/list', id: 1 } }),
    ).toBe('tools/list');
  });
});
