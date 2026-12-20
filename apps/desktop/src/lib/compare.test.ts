import { describe, expect, it } from 'vitest';
import { readAnswer, sourceOverlap } from './compare';

describe('compare', () => {
  it('reads text and source links from differently shaped replies', () => {
    const answer = readAnswer({
      content: [{ type: 'text', text: '{"response":"See https://a.example/doc."}' }],
      extra: { webUrl: 'https://b.example/x' },
    });
    expect(answer.urls).toEqual(['https://a.example/doc', 'https://b.example/x']);
    expect(answer.text).toContain('See https://a.example/doc.');
  });

  it('shows the words inside a JSON text block and retrieval extracts', () => {
    const ask = readAnswer({
      content: [{ type: 'text', text: '{"response":"Two things changed.","conversationId":"c1"}' }],
    });
    expect(ask.text).toBe('Two things changed.');
    const retrieve = readAnswer({
      content: [{ type: 'text', text: '' }],
      structuredContent: { results: [{ markdown: 'Validation moved.', url: 'https://c.example' }] },
    });
    expect(retrieve).toEqual({ text: 'Validation moved.', urls: ['https://c.example'] });
  });

  it('says which sources only one surface returned', () => {
    expect(
      sourceOverlap([
        { name: 'A', urls: ['https://x', 'https://y'] },
        { name: 'B', urls: ['https://y'] },
      ]),
    ).toEqual({ shared: ['https://y'], only: [{ name: 'A', urls: ['https://x'] }] });
  });
});
