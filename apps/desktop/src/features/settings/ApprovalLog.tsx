import { Button } from '@fluentui/react-components';
import { useApprovals } from '@/lib/approvals';
import { downloadText } from '@/lib/download';
import { formatDateTime } from '@/lib/format';

export function ApprovalLog() {
  const entries = useApprovals((state) => state.entries);
  return (
    <details>
      <summary>Approved write calls ({entries.length})</summary>
      <p>Kept on this device by the app window; it is not a tamper-proof audit trail.</p>
      <ul>
        {entries.slice(0, 50).map((entry) => (
          <li key={`${entry.at}${entry.tool}`}>
            {formatDateTime(entry.at)} · <code>{entry.tool}</code> · {entry.connection} ·{' '}
            {entry.outcome}
            {entry.preview ? ` · ${entry.preview}` : ''}
          </li>
        ))}
      </ul>
      {entries.length > 0 ? (
        <Button
          size="small"
          onClick={() => downloadText('workiq-approvals.json', JSON.stringify(entries, null, 2))}
        >
          Export log
        </Button>
      ) : null}
    </details>
  );
}
