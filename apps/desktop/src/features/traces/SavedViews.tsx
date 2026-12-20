import { useState } from 'react';
import { Button } from '@fluentui/react-components';

export interface TraceView {
  name: string;
  query: string;
  status: string;
  tenant: string;
}

const KEY = 'workiq-studio.trace-views.v1';

function load(): TraceView[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value)
      ? (value as TraceView[]).filter((view) => typeof view?.name === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Named filter combinations, kept on this computer. */
export function SavedViews({
  current,
  onApply,
}: {
  current: Omit<TraceView, 'name'>;
  onApply: (view: TraceView) => void;
}) {
  const [views, setViews] = useState(load);
  const name = [current.query, current.status === 'all' ? '' : current.status, current.tenant]
    .filter(Boolean)
    .join(' · ');
  const store = (next: TraceView[]) => {
    setViews(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage can be full or blocked; the views still work until the app closes.
    }
  };

  if (!name && views.length === 0) return null;
  return (
    <div className="env-row" role="group" aria-label="Saved views">
      {views.map((view) => (
        <span key={view.name}>
          <Button size="small" onClick={() => onApply(view)}>
            {view.name}
          </Button>
          <Button
            size="small"
            appearance="subtle"
            aria-label={`Remove view ${view.name}`}
            onClick={() => store(views.filter((entry) => entry.name !== view.name))}
          >
            ×
          </Button>
        </span>
      ))}
      {name && !views.some((view) => view.name === name) ? (
        <Button
          size="small"
          appearance="subtle"
          onClick={() => store([...views, { ...current, name }].slice(-12))}
        >
          Save this view
        </Button>
      ) : null}
    </div>
  );
}
