/**
 * A short bar for a similarity score in 0–1. Purely a reading aid next to the printed
 * number (hence aria-hidden): the number, and the note that the server produced it,
 * stay the source of truth. Scores outside 0–1 draw nothing instead of a wrong bar.
 */
export function ScoreGauge({ value }: { value: number }) {
  if (!Number.isFinite(value) || value < 0 || value > 1) return null;
  return (
    <span className="score-gauge" aria-hidden="true">
      <span className="score-gauge__fill" style={{ width: `${Math.round(value * 100)}%` }} />
    </span>
  );
}
