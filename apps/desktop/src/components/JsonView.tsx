import { useMemo, type ReactNode } from 'react';
import { prettyJson } from '@/lib/format';

const HIGHLIGHT_LIMIT = 80_000;

function highlightJson(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenPattern =
    /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let cursor = 0;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    if (match[1]) {
      if (match[2]) {
        nodes.push(
          <span className="json-token--key" key={index++}>
            {match[1]}
          </span>,
        );
        nodes.push(match[2]);
      } else {
        nodes.push(
          <span className="json-token--string" key={index++}>
            {match[1]}
          </span>,
        );
      }
    } else {
      const literal = match[0] === 'true' || match[0] === 'false' || match[0] === 'null';
      nodes.push(
        <span className={literal ? 'json-token--literal' : 'json-token--number'} key={index++}>
          {match[0]}
        </span>,
      );
    }
    cursor = tokenPattern.lastIndex;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export function JsonView({
  value,
  label = 'JSON',
  maxChars = 400_000,
}: {
  value: unknown;
  label?: string;
  maxChars?: number;
}) {
  const { text, truncated } = prettyJson(value, maxChars);
  const content = useMemo(
    () => (text.length <= HIGHLIGHT_LIMIT ? highlightJson(text) : text),
    [text],
  );
  return (
    <pre
      className="code-block"
      tabIndex={0}
      aria-label={label}
      data-truncated={truncated || undefined}
    >
      {content}
    </pre>
  );
}
