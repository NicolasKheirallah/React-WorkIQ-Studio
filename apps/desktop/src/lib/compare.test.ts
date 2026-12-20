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

  it('says which sources only one surface returned', () => {
    expect(
      sourceOverlap([
        { name: 'A', urls: ['https://x', 'https://y'] },
        { name: 'B', urls: ['https://y'] },
      ]),
    ).toEqual({ shared: ['https://y'], only: [{ name: 'A', urls: ['https://x'] }] });
  });
});
