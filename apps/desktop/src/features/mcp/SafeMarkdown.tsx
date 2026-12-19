import { Fragment, type ReactNode } from 'react';
import { openExternalUrl } from '@/lib/ipc';
import { parseSafeMarkdown, type MarkdownInline } from './safeMarkdownParser';

/**
 * React renderer for the constrained safe Markdown subset in `safeMarkdown.ts`.
 * It builds React elements only (never HTML) so untrusted grounding text cannot
 * inject markup. Unrecognised syntax stays literal text.
 */

function renderInline(nodes: MarkdownInline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.text}</Fragment>;
      case 'break':
        return <br key={key} />;
      case 'strong':
        return <strong key={key}>{renderInline(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case 'code':
        return <code key={key}>{node.text}</code>;
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              openExternalUrl(node.href);
            }}
          >
            {renderInline(node.children, key)}
          </a>
        );
    }
  });
}

export function SafeMarkdown({ source, className }: { source: string; className?: string }) {
  const blocks = parseSafeMarkdown(source);
  return (
    <div className={className}>
      {blocks.map((block, index) => {
        const key = `block-${index}`;
        if (block.type === 'paragraph') {
          return <p key={key}>{renderInline(block.children, key)}</p>;
        }
        if (block.type === 'heading') {
          const Heading = `h${Math.min(4, block.level + 1)}` as 'h2' | 'h3' | 'h4' | 'h5';
          return <Heading key={key}>{renderInline(block.children, key)}</Heading>;
        }
        const items = block.items.map((item, itemIndex) => (
          <li key={`${key}-item-${itemIndex}`}>{renderInline(item, `${key}-item-${itemIndex}`)}</li>
        ));
        return block.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
      })}
    </div>
  );
}
