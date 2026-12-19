import { useMemo } from 'react';
import { inspectUntrusted } from '@/lib/untrusted';

export function UntrustedNotice({ content }: { content: unknown }) {
  const findings = useMemo(() => inspectUntrusted(content), [content]);
  if (findings.length === 0) return null;
  return (
    <div className="untrusted-notice" role="note">
      <strong>Read this content with care. It is shown unchanged.</strong>
      <ul>
        {findings.map((finding) => (
          <li key={finding.kind}>{finding.message}</li>
        ))}
      </ul>
    </div>
  );
}
