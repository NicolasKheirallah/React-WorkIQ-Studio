import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown } from './SafeMarkdown';
import { parseSafeMarkdown, safeMarkdownHref } from './safeMarkdownParser';

const FIXTURE =
  '**Customer validation moved earlier.** The week 49 plan now puts enterprise customer validation before the partner webinar, with a go/no-go checkpoint on Friday. **Owner:** Priya Nair (synthetic).';

describe('SafeMarkdown', () => {
  it('parses the grounding fixture into strong runs, not literal asterisks', () => {
    const blocks = parseSafeMarkdown(FIXTURE);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.type).toBe('paragraph');
    const html = renderToStaticMarkup(<SafeMarkdown source={FIXTURE} />);
    expect(html).toContain('<strong>Customer validation moved earlier.</strong>');
    expect(html).toContain('<strong>Owner:</strong>');
    expect(html).not.toContain('**');
    expect(html).not.toContain('*Customer');
  });

  it('renders italic, inline code, ordered/unordered lists and safe https links', () => {
    const source = [
      'A *subtle* point with `retrieve()` and a [source](https://contoso.example/source).',
      '',
      '- first item',
      '- second item',
      '',
      '1. ordered one',
      '2. ordered two',
    ].join('\n');
    const html = renderToStaticMarkup(<SafeMarkdown source={source} />);
    expect(html).toContain('<em>subtle</em>');
    expect(html).toContain('<code>retrieve()</code>');
    expect(html).toContain('<a href="https://contoso.example/source"');
    expect(html).toContain('<ul><li>first item</li><li>second item</li></ul>');
    expect(html).toContain('<ol><li>ordered one</li><li>ordered two</li></ol>');
  });

  it('escapes raw HTML and keeps unsafe links as literal text', () => {
    const html = renderToStaticMarkup(
      <SafeMarkdown
        source={'<script>alert(1)</script> [click](javascript:alert(1)) [data](data:text/html,x)'}
      />,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toMatch(/href="(javascript|data):/i);
    expect(html).toContain('[click](javascript:alert(1))');
    expect(html).not.toContain('dangerouslySetInnerHTML');
  });

  it('rejects non-https URLs from the link guard', () => {
    expect(safeMarkdownHref('https://contoso.example/a?b=1')).toBe('https://contoso.example/a?b=1');
    expect(safeMarkdownHref('http://contoso.example/a')).toBeNull();
    expect(safeMarkdownHref('javascript:alert(1)')).toBeNull();
    expect(safeMarkdownHref('not a url')).toBeNull();
  });

  it('leaves unordered punctuation and unmatched markers literal', () => {
    const html = renderToStaticMarkup(
      <SafeMarkdown source={'2 * 3 = 6 and an unmatched ** marker'} />,
    );
    expect(html).toContain('2 * 3 = 6');
    expect(html).toContain('unmatched ** marker');
  });
});
