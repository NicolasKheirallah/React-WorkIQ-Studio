import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Tab,
  TabList,
} from '@fluentui/react-components';
import { redactValue } from '@workiq-studio/core';
import { JsonView } from '@/components/JsonView';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import { diffCatalogs, snapshotTools, type CatalogTool } from '@/lib/catalog';
import { copyText } from '@/lib/download';
import { desktop, toApiError } from '@/lib/ipc';
import type { WireFrame } from '@/lib/ipc-types';
import {
  demoRead,
  describeFrame,
  readPrompts,
  readResources,
  toolsChanged,
  type McpPrompt,
  type McpResource,
} from '@/lib/mcp-server';

type View = 'resources' | 'prompts' | 'tasks' | 'wire';

export function ServerDialog({
  open,
  onOpenChange,
  sessionId,
  modern,
  tools,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Null for the synthetic demo. */
  sessionId: string | null;
  /** Protocol 2026-07-28, where tasks have different methods. */
  modern: boolean;
  tools: CatalogTool[];
}) {
  useDialogFocusReturn(open);
  const [view, setView] = useState<View>('resources');
  const [resources, setResources] = useState<McpResource[] | null>(null);
  const [prompts, setPrompts] = useState<McpPrompt[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [answer, setAnswer] = useState<{ title: string; value: unknown } | null>(null);
  const [frames, setFrames] = useState<WireFrame[]>([]);
  const [message, setMessage] = useState('');

  const read = async (method: string, params: Record<string, unknown> = {}) => {
    setMessage('');
    try {
      return sessionId
        ? await desktop.mcpRead({ sessionId, method, params })
        : demoRead(method, params);
    } catch (error) {
      setMessage(toApiError(error).message);
      return null;
    }
  };

  const show = async (title: string, method: string, params: Record<string, unknown>) => {
    const value = await read(method, params);
    if (value !== null) setAnswer({ title, value: redactValue(value) });
  };

  const loadFrames = async () => {
    if (!sessionId) return;
    try {
      setFrames(redactValue(await desktop.mcpWire(sessionId)));
    } catch (error) {
      setMessage(toApiError(error).message);
    }
  };

  const checkTools = async () => {
    const result = (await read('tools/list')) as { tools?: CatalogTool[] } | null;
    if (!result) return;
    const diff = diffCatalogs(snapshotTools(tools), snapshotTools(result.tools ?? []));
    const count = diff.added.length + diff.removed.length + diff.changed.length;
    setMessage(
      count
        ? `Changed since connecting: ${[...diff.added, ...diff.removed, ...diff.changed.map((c) => c.name)].join(', ')}. Disconnect and connect again to use the new definitions.`
        : 'The first page of tools matches what was loaded when you connected.',
    );
    await loadFrames();
  };

  const select = (next: View) => {
    setView(next);
    setAnswer(null);
    setMessage('');
    if (next === 'wire') void loadFrames();
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Server</DialogTitle>
          <DialogContent>
            <TabList selectedValue={view} onTabSelect={(_, data) => select(data.value as View)}>
              <Tab value="resources">Resources</Tab>
              <Tab value="prompts">Prompts</Tab>
              <Tab value="tasks">Tasks</Tab>
              <Tab value="wire">Protocol log</Tab>
            </TabList>
            <p role="status">{message}</p>

            {view === 'resources' ? (
              <>
                <Button
                  onClick={() =>
                    void read('resources/list').then((r) => r && setResources(readResources(r)))
                  }
                >
                  List resources
                </Button>
                {resources?.length === 0 ? <p>The server listed no resources.</p> : null}
                <ul>
                  {resources?.map((resource) => (
                    <li key={resource.uri}>
                      <code>{resource.name}</code> {resource.description}{' '}
                      <Button
                        size="small"
                        aria-label={`Read ${resource.name}`}
                        onClick={() =>
                          void show(resource.name, 'resources/read', { uri: resource.uri })
                        }
                      >
                        Read
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {view === 'prompts' ? (
              <>
                <Button
                  onClick={() =>
                    void read('prompts/list').then((r) => r && setPrompts(readPrompts(r)))
                  }
                >
                  List prompts
                </Button>
                {prompts?.length === 0 ? <p>The server listed no prompts.</p> : null}
                <ul>
                  {prompts?.map((prompt) => (
                    <li key={prompt.name}>
                      <code>{prompt.name}</code> {prompt.description}
                      {prompt.arguments.map((argument) => (
                        <Input
                          key={argument.name}
                          aria-label={`${prompt.name}: ${argument.name}`}
                          placeholder={
                            argument.required ? `${argument.name} (required)` : argument.name
                          }
                          value={values[`${prompt.name}.${argument.name}`] ?? ''}
                          onChange={(_, data) =>
                            setValues({
                              ...values,
                              [`${prompt.name}.${argument.name}`]: data.value,
                            })
                          }
                        />
                      ))}
                      <Button
                        size="small"
                        aria-label={`Get prompt ${prompt.name}`}
                        onClick={() =>
                          void show(prompt.name, 'prompts/get', {
                            name: prompt.name,
                            arguments: Object.fromEntries(
                              prompt.arguments.flatMap((argument) => {
                                const value = values[`${prompt.name}.${argument.name}`];
                                return value ? [[argument.name, value]] : [];
                              }),
                            ),
                          })
                        }
                      >
                        Get
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {view === 'tasks' ? (
              <>
                <p className="field-help">
                  Some servers answer a call with a task. Studio follows it for up to five minutes;
                  after that, check it here. Task support has not been verified against a real
                  server.
                </p>
                <div className="env-row">
                  <Input
                    aria-label="Task ID"
                    value={values.taskId ?? ''}
                    onChange={(_, data) => setValues({ ...values, taskId: data.value })}
                  />
                  <Button
                    disabled={!values.taskId}
                    onClick={() => void show('Task status', 'tasks/get', { taskId: values.taskId })}
                  >
                    Check task
                  </Button>
                  {modern ? (
                    <Button
                      disabled={!values.taskId}
                      onClick={() =>
                        void show('Task cancellation', 'tasks/cancel', { taskId: values.taskId })
                      }
                    >
                      Cancel task
                    </Button>
                  ) : (
                    <Button
                      disabled={!values.taskId}
                      onClick={() =>
                        void show('Task result', 'tasks/result', { taskId: values.taskId })
                      }
                    >
                      Get result
                    </Button>
                  )}
                </div>
              </>
            ) : null}

            {view === 'wire' ? (
              sessionId ? (
                <>
                  <p className="field-help">
                    The last 200 messages on this connection. Request headers are never recorded.
                  </p>
                  {toolsChanged(frames) ? <p>The server reported that its tools changed.</p> : null}
                  <div className="env-row">
                    <Button size="small" onClick={() => void loadFrames()}>
                      Refresh
                    </Button>
                    <Button size="small" onClick={() => void checkTools()}>
                      Check for tool changes
                    </Button>
                    <Button
                      size="small"
                      appearance="subtle"
                      onClick={() => void copyText(JSON.stringify(frames, null, 2))}
                    >
                      Copy log
                    </Button>
                  </div>
                  <ol className="leaf-list">
                    {frames.map((frame, index) => (
                      <li key={index}>
                        <details>
                          <summary>
                            {frame.direction === 'out' ? '→' : '←'} {describeFrame(frame)}
                          </summary>
                          <pre>{JSON.stringify(frame.message, null, 2)}</pre>
                        </details>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <p>The synthetic demo sends nothing, so there is no protocol log.</p>
              )
            ) : null}

            {answer && view !== 'wire' ? (
              <>
                <h3>{answer.title}</h3>
                <UntrustedNotice content={answer.value} />
                <JsonView value={answer.value} label={`Response for ${answer.title}`} />
              </>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
