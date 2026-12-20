import type { TraceRecord, TraceSpan } from '@/lib/trace';
import { formatDuration } from '@/lib/format';

function spanClasses(span: TraceSpan): string {
  const parts = ['gantt__bar', `gantt__bar--${span.kind}`];
  if (span.status === 'error') parts.push('gantt__bar--error');
  if (span.status === 'cancelled') parts.push('gantt__bar--cancelled');
  return parts.join(' ');
}

export function TraceTimeline({ trace, dense = false }: { trace: TraceRecord; dense?: boolean }) {
  const lastEnd = trace.spans.reduce(
    (max, span) => Math.max(max, span.startMs + span.durationMs),
    0,
  );
  const total = Math.max(1, trace.response.durationMs, lastEnd);

  return (
    <div className={`gantt${dense ? ' gantt--dense' : ''}`}>
      <div className="gantt__head" aria-hidden="true">
        <span>Stage</span>
        <span>
          <span className="gantt__head-wide">Client-observed span</span>
          <span className="gantt__head-narrow">Span</span>
        </span>
        <span>Duration</span>
      </div>
      <div className="gantt__list" role="list" aria-label="Client-observed execution spans">
        {trace.spans.map((span) => {
          const left = Math.min(96, (span.startMs / total) * 100);
          const width = Math.max(2, Math.min(100 - left, (span.durationMs / total) * 100));
          return (
            <div
              key={span.id}
              className="gantt__row"
              data-status={span.status}
              role="listitem"
              aria-label={`${span.name}: ${formatDuration(span.durationMs)}, starts at ${formatDuration(span.startMs)}, ${span.kind}, ${span.status}`}
              title={`${span.name} · starts at ${formatDuration(span.startMs)} · duration ${formatDuration(span.durationMs)} · ${span.kind}${span.detail ? ` · ${span.detail}` : ''}`}
            >
              <div className="gantt__label">
                {span.name}
                {!dense && span.detail ? (
                  <span className="gantt__detail">{span.detail}</span>
                ) : null}
              </div>
              <div className="gantt__track" aria-hidden="true">
                <div
                  className={spanClasses(span)}
                  style={{ marginLeft: `${left}%`, width: `${width}%` }}
                />
              </div>
              <div className="gantt__value">{formatDuration(span.durationMs)}</div>
            </div>
          );
        })}
      </div>
      <div className="gantt__foot">
        <span>Client-observed spans only</span>
        <span>
          total <strong>{formatDuration(trace.response.durationMs)}</strong>
        </span>
      </div>
    </div>
  );
}
