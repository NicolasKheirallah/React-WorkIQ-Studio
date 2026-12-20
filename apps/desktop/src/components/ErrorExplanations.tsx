import { explainError } from '@/lib/explain-error';

export function ErrorExplanations({ text }: { text: string }) {
  const found = explainError(text);
  if (found.length === 0) return null;
  return (
    <ul className="error-explanations">
      {found.map((entry) => (
        <li key={entry.code}>
          <strong>{entry.code}</strong>: {entry.cause} {entry.fix}
        </li>
      ))}
    </ul>
  );
}
