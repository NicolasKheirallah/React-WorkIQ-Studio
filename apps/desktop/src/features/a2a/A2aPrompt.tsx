import { useState } from 'react';
import { Button, Checkbox, Input } from '@fluentui/react-components';
import { buildInteractionResponse, type A2aAnswer, type A2aInteraction } from '@/lib/a2a';
import { openExternalUrl } from '@/lib/ipc';

/** One thing a paused task is waiting for. The text comes from the agent and is not trusted. */
export function A2aPrompt({
  asked,
  busy,
  onAnswer,
}: {
  asked: A2aInteraction;
  busy: boolean;
  onAnswer: (data: Record<string, unknown>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = (given: A2aAnswer) => {
    try {
      onAnswer(buildInteractionResponse(asked, given));
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  if (asked.type === 'confirmation') {
    return (
      <fieldset>
        <legend>The agent asks to confirm an action</legend>
        <p>{asked.prompt}</p>
        <div className="env-row">
          <Button disabled={busy} onClick={() => answer({ type: 'confirmation', option: 'Allow' })}>
            Allow
          </Button>
          <Button disabled={busy} onClick={() => answer({ type: 'confirmation', option: 'Deny' })}>
            Deny
          </Button>
        </div>
      </fieldset>
    );
  }

  if (asked.type === 'auth') {
    const safe = asked.signInUrl.startsWith('https://');
    return (
      <fieldset>
        <legend>The agent asks you to sign in</legend>
        <p className="field-help">
          Check the address before opening it: <code>{asked.signInUrl}</code>
        </p>
        <div className="env-row">
          <Button
            disabled={!safe}
            onClick={() => {
              openExternalUrl(asked.signInUrl);
              setOpened(true);
            }}
          >
            Open sign-in page
          </Button>
          <Button disabled={busy || !opened} onClick={() => answer({ type: 'auth' })}>
            I have finished signing in
          </Button>
        </div>
      </fieldset>
    );
  }

  if (asked.type !== 'form') return null;
  return (
    <fieldset>
      <legend>The agent asks for input</legend>
      <p className="field-help">Do not enter passwords or other secrets.</p>
      {asked.fields.map((field) => {
        const set = (value: string) => setValues((all) => ({ ...all, [field.name]: value }));
        const label = `${field.name}${field.required ? ' (required)' : ''}`;
        return field.type === 'boolean' ? (
          <Checkbox
            key={field.name}
            label={label}
            checked={values[field.name] === 'true'}
            onChange={(_, data) => set(String(data.checked === true))}
          />
        ) : (
          <label className="field-help" key={field.name}>
            {label}{' '}
            <Input value={values[field.name] ?? ''} onChange={(_, data) => set(data.value)} />
          </label>
        );
      })}
      <div className="env-row">
        <Button disabled={busy} onClick={() => answer({ type: 'form', action: 'Accept', values })}>
          Send answer
        </Button>
        <Button disabled={busy} onClick={() => answer({ type: 'form', action: 'Decline' })}>
          Decline
        </Button>
        <Button disabled={busy} onClick={() => answer({ type: 'form', action: 'Cancel' })}>
          Cancel request
        </Button>
      </div>
      <p role="alert">{problem}</p>
    </fieldset>
  );
}
