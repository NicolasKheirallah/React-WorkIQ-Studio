import type { RetrievalHitView } from '@/lib/retrieval';
import { summariseHits } from '@/lib/retrieval-insights';

const list = (entries: Array<[string, number]>) =>
  entries.map(([name, count]) => `${name} (${count})`).join(', ') || 'none';

export function HitSummary({ hits }: { hits: readonly RetrievalHitView[] }) {
  if (hits.length === 0) return null;
  const summary = summariseHits(hits);
  return (
    <details>
      <summary>Source coverage and link checks</summary>
      <dl className="mini-facts">
        <dt>Sites</dt>
        <dd>{list(summary.hosts)}</dd>
        <dt>Types</dt>
        <dd>{list(summary.types)}</dd>
        <dt>Repeated links</dt>
        <dd>{summary.duplicates}</dd>
        <dt>Without a link</dt>
        <dd>{summary.missingUrl}</dd>
        <dt>Without a sensitivity label</dt>
        <dd>{summary.unlabelled}</dd>
        <dt>Not changed for a year</dt>
        <dd>{summary.stale} (only hits that returned a modified date)</dd>
      </dl>
    </details>
  );
}
