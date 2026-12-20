import { useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
} from '@fluentui/react-components';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { openExternalUrl } from '@/lib/ipc';
import type { McpResume } from '@/lib/ipc-types';
import { buildResponses, type Elicitation } from '@/lib/mcp-server';

/** The server's questions. Answering sends the same call again with them. */
export function ElicitationDialog({
  asked,
  onAnswer,
  onClose,
}: {
  asked: Elicitation;
  onAnswer: (resume: McpResume) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const answer = (action: 'accept' | 'decline') => {
    try {
      onAnswer(buildResponses(asked, values, action));
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const set = (key: string, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>The server asks for input</DialogTitle>
          <DialogContent>
            <p className="field-help">
              These questions come from the server, not from Microsoft or Studio. Do not enter
              passwords or other secrets.
            </p>
            <UntrustedNotice content={asked.questions} />
            {asked.questions.map((question) => (
              <fieldset key={question.key}>
                <legend>{question.message}</legend>
                {question.mode === 'url' && question.url ? (
                  <div className="form-field">
                    <p className="field-help">
                      Out-of-band URL elicitation (untrusted server URL). Verify the host before
                      opening in your browser: <code>{question.url}</code>
                    </p>
                    <Button
                      size="small"
                      appearance="secondary"
                      onClick={() => openExternalUrl(question.url!)}
                    >
                      Open external URL
                    </Button>
                  </div>
                ) : null}
                {question.fields.map((field) => {
                  const key = `${question.key}.${field.name}`;
                  return (
                    <div className="form-field" key={key}>
                      <label className="field-label" htmlFor={key}>
                        {field.name}
                        {field.required ? ' (required)' : ''}
                      </label>
                      {field.type === 'boolean' ? (
                        <Checkbox
                          id={key}
                          checked={values[key] === 'true'}
                          onChange={(_, data) => set(key, String(data.checked === true))}
                        />
                      ) : field.options.length ? (
                        <select
                          id={key}
                          className="native-select"
                          value={values[key] ?? ''}
                          onChange={(event) => set(key, event.target.value)}
                        >
                          <option value="">Choose…</option>
                          {field.options.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          id={key}
                          value={values[key] ?? ''}
                          onChange={(_, data) => set(key, data.value)}
                        />
                      )}
                      {field.description ? <p className="field-help">{field.description}</p> : null}
                    </div>
                  );
                })}
              </fieldset>
            ))}
            <p role="alert">{problem}</p>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => answer('decline')}>
              Decline
            </Button>
            <Button appearance="primary" onClick={() => answer('accept')}>
              Send answer
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
