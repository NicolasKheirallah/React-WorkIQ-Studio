/** Requests and events for A2A 1.0 and 0.3. */

export type A2aVersion = '1.0' | '0.3';
export type A2aAction = 'send' | 'stream' | 'get' | 'cancel';

const METHODS: Record<A2aVersion, Record<A2aAction, string>> = {
  '1.0': {
    send: 'SendMessage',
    stream: 'SendStreamingMessage',
    get: 'GetTask',
    cancel: 'CancelTask',
  },
  '0.3': {
    send: 'message/send',
    stream: 'message/stream',
    get: 'tasks/get',
    cancel: 'tasks/cancel',
  },
};

export function buildA2aCall(
  version: A2aVersion,
  action: A2aAction,
  input: { text?: string; messageId?: string; taskId?: string; contextId?: string },
): { method: string; params: Record<string, unknown> } {
  const method = METHODS[version][action];
  if (action === 'get' || action === 'cancel') return { method, params: { id: input.taskId } };
  const modern = version === '1.0';
  return {
    method,
    params: {
      message: {
        ...(modern ? {} : { kind: 'message' }),
        messageId: input.messageId,
        role: modern ? 'ROLE_USER' : 'user',
        parts: [modern ? { text: input.text } : { kind: 'text', text: input.text }],
        ...(input.taskId ? { taskId: input.taskId } : {}),
        ...(input.contextId ? { contextId: input.contextId } : {}),
      },
    },
  };
}

export interface A2aEvent {
  kind: 'task' | 'status' | 'artifact' | 'message' | 'error' | 'other';
  state: string;
  text: string;
  taskId: string;
  contextId: string;
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const textOf = (parts: unknown) =>
  Array.isArray(parts) ? parts.map((part) => str(record(part).text)).join('') : '';

/** `TASK_STATE_INPUT_REQUIRED` and `input-required` are the same state. */
const stateOf = (status: unknown) =>
  str(record(status).state)
    .replace(/^TASK_STATE_/, '')
    .toLowerCase()
    .replaceAll('_', '-');

export const isPaused = (state: string) => state === 'input-required' || state === 'auth-required';

export function readA2aEvent(message: unknown): A2aEvent {
  const root = record(message);
  const empty = { state: '', text: '', taskId: '', contextId: '' };
  if (root.error) return { ...empty, kind: 'error', text: str(record(root.error).message) };

  let result = record(root.result);
  let kind = str(result.kind);
  for (const [key, name] of [
    ['task', 'task'],
    ['message', 'message'],
    ['statusUpdate', 'status-update'],
    ['artifactUpdate', 'artifact-update'],
  ] as const) {
    if (result[key] && typeof result[key] === 'object') {
      result = record(result[key]);
      kind = name;
    }
  }
  // A 1.0 GetTask reply is the task itself.
  if (!kind && result.status) kind = 'task';

  const ids = {
    taskId: str(result.taskId) || (kind === 'task' ? str(result.id) : ''),
    contextId: str(result.contextId),
  };
  const statusText = textOf(record(record(result.status).message).parts);
  const artifacts = Array.isArray(result.artifacts) ? result.artifacts : [result.artifact];
  const artifactText = artifacts.map((entry) => textOf(record(entry).parts)).join('');

  switch (kind) {
    case 'task':
      return {
        ...ids,
        kind: 'task',
        state: stateOf(result.status),
        text: artifactText || statusText,
      };
    case 'status-update':
      return { ...ids, kind: 'status', state: stateOf(result.status), text: statusText };
    case 'artifact-update':
      return { ...ids, kind: 'artifact', state: '', text: artifactText };
    case 'message':
      return { ...ids, kind: 'message', state: '', text: textOf(result.parts) };
    default:
      return { ...ids, kind: 'other', state: '', text: '' };
  }
}

/** A made-up exchange so the screen works without an agent. */
export function demoA2aEvents(text: string): unknown[] {
  const ids = { taskId: 'demo-task', contextId: 'demo-context' };
  return [
    {
      result: {
        task: {
          id: ids.taskId,
          contextId: ids.contextId,
          status: { state: 'TASK_STATE_SUBMITTED' },
        },
      },
    },
    { result: { statusUpdate: { ...ids, status: { state: 'TASK_STATE_WORKING' } } } },
    {
      result: {
        artifactUpdate: { ...ids, artifact: { parts: [{ text: `Synthetic answer to: ${text}` }] } },
      },
    },
    { result: { statusUpdate: { ...ids, status: { state: 'TASK_STATE_COMPLETED' } } } },
  ];
}
