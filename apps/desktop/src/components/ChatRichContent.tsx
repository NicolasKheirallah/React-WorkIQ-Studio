import { Fragment, useEffect, useState } from 'react';
import { Button } from '@fluentui/react-components';
import { Delete20Regular, Open16Regular } from '@fluentui/react-icons';
import { SafeMarkdown } from '@/features/mcp/SafeMarkdown';
import { JsonView } from '@/components/JsonView';
import { parseInlineEntityTags } from '@/lib/chat';
import {
  deleteSavedChat,
  listSavedChats,
  saveChatHistory,
  type ChatHistoryCollection,
  type SavedChatHistoryEntry,
} from '@/lib/chat-history';
import { openExternalUrl } from '@/lib/ipc';
import { relativeTime } from '@/lib/format';

/** Render chat response text with inline `<Person>`, `<File>`, and `<Event>` chips. */
export function ChatTextWithEntities({ text, className }: { text: string; className?: string }) {
  const tokens = parseInlineEntityTags(text);
  const hasEntities = tokens.some((token) => token.kind !== 'text');
  if (!hasEntities) {
    return <SafeMarkdown source={text} className={className} />;
  }
  return (
    <div className={className}>
      {tokens.map((token, idx) =>
        token.kind === 'text' ? (
          <Fragment key={idx}>
            <SafeMarkdown source={token.value} />
          </Fragment>
        ) : (
          <span
            key={idx}
            className="workiq-meta-pill"
            title={`Inline ${token.kind} entity tag returned by Copilot`}
            style={{ marginInline: 2 }}
          >
            {token.kind}: {token.value}
          </span>
        ),
      )}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function renderCardElement(el: unknown, index: number) {
  if (!isRecord(el)) return null;
  const type = typeof el.type === 'string' ? el.type : '';
  if (type === 'TextBlock' && typeof el.text === 'string') {
    const bold = el.weight === 'Bolder' || el.size === 'Large' || el.size === 'ExtraLarge';
    return bold ? (
      <p key={index} style={{ fontWeight: 600, margin: '4px 0' }}>
        {el.text}
      </p>
    ) : (
      <p key={index} style={{ margin: '4px 0' }}>
        {el.text}
      </p>
    );
  }
  if (type === 'FactSet' && Array.isArray(el.facts)) {
    return (
      <dl key={index} className="workiq-source__metadata">
        {el.facts.filter(isRecord).map((fact, fi) => (
          <div key={fi}>
            <dt>{typeof fact.title === 'string' ? fact.title : ''}</dt>
            <dd>{typeof fact.value === 'string' ? fact.value : ''}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (type === 'ColumnSet' && Array.isArray(el.columns)) {
    return (
      <div key={index} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '4px 0' }}>
        {el.columns.filter(isRecord).map((col, ci) => (
          <div key={ci} style={{ flex: '1 1 140px' }}>
            {Array.isArray(col.items) ? col.items.map(renderCardElement) : null}
          </div>
        ))}
      </div>
    );
  }
  if (type === 'Container' && Array.isArray(el.items)) {
    return <div key={index}>{el.items.map(renderCardElement)}</div>;
  }
  return null;
}

/** Safe, script-free Adaptive Card viewer with raw JSON inspection. */
export function AdaptiveCardsViewer({ cards }: { cards?: Record<string, unknown>[] }) {
  if (!cards || cards.length === 0) return null;
  return (
    <details className="workiq-advanced" style={{ marginTop: 8 }}>
      <summary>
        Adaptive Cards ({cards.length} {cards.length === 1 ? 'card' : 'cards'} · safe viewer)
      </summary>
      {cards.map((card, index) => {
        const body = Array.isArray(card.body) ? card.body : [];
        const actions = Array.isArray(card.actions) ? card.actions.filter(isRecord) : [];
        return (
          <div
            key={index}
            style={{
              border: '1px solid var(--colorNeutralStroke1)',
              borderRadius: 6,
              padding: 10,
              marginTop: 8,
            }}
          >
            {body.map(renderCardElement)}
            {actions.length > 0 ? (
              <div className="env-row" style={{ marginTop: 6 }}>
                {actions.map((action, ai) => {
                  const url = typeof action.url === 'string' ? action.url : '';
                  const title = typeof action.title === 'string' ? action.title : 'Open link';
                  return action.type === 'Action.OpenUrl' && /^https:\/\//i.test(url) ? (
                    <Button
                      key={ai}
                      size="small"
                      appearance="subtle"
                      icon={<Open16Regular />}
                      onClick={() => openExternalUrl(url)}
                    >
                      {title}
                    </Button>
                  ) : null;
                })}
              </div>
            ) : null}
            <details style={{ marginTop: 6 }}>
              <summary>Raw card JSON</summary>
              <JsonView value={card} label={`Adaptive card ${index + 1}`} />
            </details>
          </div>
        );
      })}
    </details>
  );
}

/** Auto-persisted local conversation history list for Graph Chat and Work IQ REST Chat. */
export function ChatHistoryPanel({
  collection,
  currentId,
  mode,
  turns,
}: {
  collection: ChatHistoryCollection;
  currentId?: string;
  mode: 'demo' | 'live';
  turns: Array<{ question: string; answer: string; at: string }>;
}) {
  const [entries, setEntries] = useState<SavedChatHistoryEntry[]>([]);
  const [selected, setSelected] = useState<SavedChatHistoryEntry | null>(null);

  useEffect(() => {
    let alive = true;
    void listSavedChats(collection).then((list) => {
      if (alive) setEntries(list);
    });
    return () => {
      alive = false;
    };
  }, [collection]);

  useEffect(() => {
    if (turns.length === 0) return;
    const id = currentId || `${collection}-${turns[0]!.at}`;
    const entry: SavedChatHistoryEntry = {
      id,
      title: turns[0]!.question.slice(0, 64) || 'Saved chat',
      mode,
      updatedAt: turns.at(-1)!.at,
      turnCount: turns.length,
      ...(currentId ? { conversationId: currentId } : {}),
      turns,
    };
    void saveChatHistory(collection, entry).then(() => listSavedChats(collection).then(setEntries));
  }, [collection, currentId, mode, turns]);

  const remove = async (id: string) => {
    await deleteSavedChat(collection, id);
    if (selected?.id === id) setSelected(null);
    setEntries(await listSavedChats(collection));
  };

  return (
    <details className="chat-panel" style={{ marginTop: 12 }}>
      <summary>Saved local conversations ({entries.length})</summary>
      {entries.length === 0 ? (
        <p className="field-help">Conversations auto-save locally after each turn.</p>
      ) : (
        <ul className="leaf-list">
          {entries.map((entry) => (
            <li key={entry.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => setSelected(entry)}
                style={{ flex: 1, textAlign: 'left' }}
              >
                <strong>{entry.title}</strong> · {entry.turnCount} turns · {entry.mode} ·{' '}
                {relativeTime(entry.updatedAt)}
              </button>
              <Button
                size="small"
                appearance="subtle"
                icon={<Delete20Regular />}
                aria-label={`Delete saved chat ${entry.title}`}
                onClick={() => void remove(entry.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <div style={{ marginTop: 8 }}>
          <strong>{selected.title}</strong>
          <ol>
            {selected.turns.map((t, i) => (
              <li key={i}>
                <div>
                  <strong>You:</strong> {t.question}
                </div>
                <div>
                  <strong>Copilot:</strong> {t.answer}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </details>
  );
}
