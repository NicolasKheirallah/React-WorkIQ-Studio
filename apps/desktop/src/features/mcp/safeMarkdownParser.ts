/**
 * A deliberately small Markdown renderer for untrusted grounding text.
 *
 * It supports paragraphs, line breaks, ordered and unordered lists, bold,
 * italic, inline code and https links. Everything else is emitted as literal
 * text. Output is always a React node tree, never HTML, so the source cannot
 * inject markup. Any construct the parser does not recognise keeps its original
 * characters — the server's text is never silently rewritten.
 */

export type MarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'break' }
  | { type: 'strong'; children: MarkdownInline[] }
  | { type: 'em'; children: MarkdownInline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: MarkdownInline[] };

export type MarkdownBlock =
  | { type: 'paragraph'; children: MarkdownInline[] }
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: MarkdownInline[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInline[][] };

/** Only absolute https URLs are accepted; everything else stays literal text. */
export function safeMarkdownHref(raw: string): string | null {
  const candidate = raw.trim().replace(/^<|>$/g, '');
  if (!/^https:\/\//i.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}

function isWordCharacter(value: string | undefined): boolean {
  return Boolean(value && /[A-Za-z0-9]/.test(value));
}

export function parseMarkdownInline(input: string): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) {
      out.push({ type: 'text', text: buffer });
      buffer = '';
    }
  };

  let i = 0;
  while (i < input.length) {
    const char = input[i]!;

    if (char === '\\' && i + 1 < input.length && /[\\`*_{}[\]()#+\-.!]/.test(input[i + 1]!)) {
      buffer += input[i + 1];
      i += 2;
      continue;
    }

    if (char === '\n') {
      flush();
      out.push({ type: 'break' });
      i += 1;
      continue;
    }

    if (char === '`') {
      const end = input.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
      buffer += char;
      i += 1;
      continue;
    }

    if (input.startsWith('**', i) || input.startsWith('__', i)) {
      const marker = input.slice(i, i + 2);
      const end = input.indexOf(marker, i + 2);
      if (end > i + 2 && input[end - 1] !== ' ') {
        flush();
        out.push({ type: 'strong', children: parseMarkdownInline(input.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
      buffer += marker;
      i += 2;
      continue;
    }

    if (char === '*' || char === '_') {
      const previous = input[i - 1];
      const next = input[i + 1];
      const canOpen =
        Boolean(next && !/\s/.test(next)) && (char === '*' || !isWordCharacter(previous));
      if (canOpen) {
        const end = input.indexOf(char, i + 1);
        const canClose =
          end > i + 1 &&
          Boolean(input[end - 1] && !/\s/.test(input[end - 1]!)) &&
          (char === '*' || !isWordCharacter(input[end + 1]));
        if (canClose) {
          flush();
          out.push({ type: 'em', children: parseMarkdownInline(input.slice(i + 1, end)) });
          i = end + 1;
          continue;
        }
      }
      buffer += char;
      i += 1;
      continue;
    }

    if (char === '[') {
      const labelEnd = input.indexOf(']', i + 1);
      if (labelEnd !== -1 && input[labelEnd + 1] === '(') {
        const urlEnd = input.indexOf(')', labelEnd + 2);
        if (urlEnd !== -1) {
          const href = safeMarkdownHref(input.slice(labelEnd + 2, urlEnd));
          if (href) {
            flush();
            out.push({
              type: 'link',
              href,
              children: parseMarkdownInline(input.slice(i + 1, labelEnd)),
            });
            i = urlEnd + 1;
            continue;
          }
        }
      }
      buffer += char;
      i += 1;
      continue;
    }

    buffer += char;
    i += 1;
  }

  flush();
  return out;
}

export function parseSafeMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'paragraph', children: parseMarkdownInline(paragraph.join('\n')) });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({
        type: 'list',
        ordered: list.ordered,
        items: list.items.map((item) => parseMarkdownInline(item)),
      });
      list = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const listMatch = /^\s{0,3}([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (listMatch) {
      flushParagraph();
      const ordered = /^\d/.test(listMatch[1] ?? '');
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push(listMatch[2] ?? '');
      continue;
    }

    flushList();
    const headingMatch = /^\s{0,3}(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: Math.min(4, headingMatch[1]!.length) as 1 | 2 | 3 | 4,
        children: parseMarkdownInline(headingMatch[2] ?? ''),
      });
      continue;
    }

    paragraph.push(line.trim());
  }

  flushParagraph();
  flushList();
  return blocks;
}
