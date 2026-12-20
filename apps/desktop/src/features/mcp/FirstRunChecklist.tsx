import { Button } from '@fluentui/react-components';
import { CheckmarkCircle16Filled, Circle16Regular } from '@fluentui/react-icons';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { routeHref } from '@/app/routes';

/** Each step is ticked from what has been observed on this device, never by hand. */
export function FirstRunChecklist({
  connected,
  onConnect,
}: {
  /** A session to a real server, not the offline demo. */
  connected: boolean;
  onConnect: () => void;
}) {
  const dismissed = useAppStore((state) => state.settings.checklistDismissed);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const hasProfile = useAppStore((state) =>
    state.profiles.some((profile) => profile.clientId.trim() && profile.tenant.trim()),
  );
  const liveTraces = useLibraryStore((state) => state.traces).filter(
    (trace) => !trace.synthetic && trace.surface !== 'retrieval',
  );
  const readDone = liveTraces.some((trace) => trace.response.ok && trace.policy?.access === 'read');
  if (dismissed || readDone) return null;

  const steps = [
    {
      title: 'Connect to an MCP server',
      done: connected || liveTraces.length > 0,
      action: (
        <Button size="small" onClick={onConnect}>
          Connect
        </Button>
      ),
    },
    {
      title: 'Run a read-only tool and get a result',
      done: false,
      action: <span className="first-run__hint">Pick a tool marked read, then Run.</span>,
    },
    {
      title: 'For Work IQ: save a sign-in profile (optional for other servers)',
      done: hasProfile,
      action: <a href={routeHref('connections', 'new')}>Add profile</a>,
    },
  ];

  return (
    <section className="first-run" aria-label="Getting started">
      <strong className="first-run__title">Getting started</strong>
      <ol>
        {steps.map((step) => (
          <li key={step.title} className={step.done ? 'first-run__step--done' : undefined}>
            <span className="first-run__icon" aria-hidden="true">
              {step.done ? <CheckmarkCircle16Filled /> : <Circle16Regular />}
            </span>
            <span className="first-run__body">
              <span className="first-run__label">
                <span className="visually-hidden">{step.done ? 'Done: ' : 'To do: '}</span>
                {step.title}
              </span>
              {step.done ? null : step.action}
            </span>
          </li>
        ))}
      </ol>
      <Button
        size="small"
        appearance="subtle"
        onClick={() => updateSettings({ checklistDismissed: true })}
      >
        Hide
      </Button>
    </section>
  );
}
