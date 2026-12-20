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

/** Work IQ puts its pause requests and their answers in data parts of this type. */
export const INTERACTION_TYPE = 'application/vnd.ms-workiq.interaction+json';

export interface A2aLocation {
  timeZone: string;
  /** Minutes from UTC, negative to the west (the opposite of `getTimezoneOffset`). */
  timeZoneOffset: number;
}

export const currentLocation = (now = new Date()): A2aLocation => ({
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  timeZoneOffset: -now.getTimezoneOffset() || 0,
});

/** The time zone is only shared with Work IQ, not with whatever agent URL was typed in. */
export function isWorkIqUrl(url: string): boolean {
  try {
    return new URL(url).hostname === 'workiq.svc.cloud.microsoft';
  } catch {
    return false;
  }
}

export function buildA2aCall(
  version: A2aVersion,
  action: A2aAction,
  input: {
    text?: string;
    messageId?: string;
    taskId?: string;
    contextId?: string;
    /** An answer to a pause request, sent instead of text (1.0 only). */
    data?: Record<string, unknown>;
    location?: A2aLocation;
  },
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
        parts: [
          modern
            ? input.data
              ? { mediaType: INTERACTION_TYPE, data: input.data }
              : { text: input.text }
            : { kind: 'text', text: input.text },
        ],
        ...(input.location ? { metadata: { Location: input.location } } : {}),
        ...(input.taskId ? { taskId: input.taskId } : {}),
        ...(input.contextId ? { contextId: input.contextId } : {}),
      },
    },
  };
}

export interface A2aField {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
}

/** What a paused task is waiting for. `text` means an ordinary message answers it. */
export type A2aInteraction =
  | { type: 'auth'; sourceRequestId: string; actionId: string; signInUrl: string }
  | {
      type: 'confirmation';
      prompt: string;
      requestId: string;
      sourceRequestId: string;
      actionId: string;
    }
  | { type: 'form'; sourceRequestId: string; actionId: string; fields: A2aField[] }
  | { type: 'text' };

export interface A2aEvent {
  interactions?: A2aInteraction[];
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

function readInteraction(data: unknown): A2aInteraction | null {
  const auth = record(record(data)['auth-required']);
  if (str(auth.actionId)) {
    return {
      type: 'auth',
      sourceRequestId: str(auth.sourceRequestId),
      actionId: str(auth.actionId),
      signInUrl: str(auth.signInUrl),
    };
  }
  const input = record(record(data)['input-required']);
  const ids = { sourceRequestId: str(input.sourceRequestId), actionId: str(input.actionId) };
  if (input.type === 'confirmation_required') {
    return {
      type: 'confirmation',
      prompt: str(input.prompt),
      requestId: str(input.requestId),
      ...ids,
    };
  }
  if (input.type !== 'user_input_required') return null;
  const fields = Object.entries(record(input.inputFields)).map(([name, value]): A2aField => {
    const kind = str(record(value).type).toLowerCase();
    return {
      name,
      type:
        kind === 'boolean'
          ? 'boolean'
          : /int|number|double|decimal/.test(kind)
            ? 'number'
            : 'string',
      required: record(value).isRequired === true,
    };
  });
  return fields.length ? { type: 'form', fields, ...ids } : { type: 'text' };
}

const interactionsOf = (parts: unknown): A2aInteraction[] =>
  (Array.isArray(parts) ? parts : []).flatMap((part) => {
    if (record(part).mediaType !== INTERACTION_TYPE) return [];
    const found = readInteraction(record(part).data);
    return found ? [found] : [];
  });

export type A2aAnswer =
  | { type: 'auth' }
  | { type: 'confirmation'; option: 'Allow' | 'Deny' }
  | { type: 'form'; action: 'Accept' | 'Decline' | 'Cancel'; values?: Record<string, string> };

/** The data part that answers one pause request. Throws when a required field is missing. */
export function buildInteractionResponse(
  asked: A2aInteraction,
  answer: A2aAnswer,
): Record<string, unknown> {
  if (asked.type === 'auth' && answer.type === 'auth') {
    const { sourceRequestId, actionId } = asked;
    return { 'auth-response': { sourceRequestId, actionId, status: 'Complete' } };
  }
  if (asked.type === 'confirmation' && answer.type === 'confirmation') {
    const { requestId, sourceRequestId, actionId } = asked;
    return {
      'confirmation-response': {
        ...(requestId ? { requestId } : {}),
        sourceRequestId,
        actionId,
        confirmationOption: answer.option,
      },
    };
  }
  if (asked.type === 'form' && answer.type === 'form') {
    const { sourceRequestId, actionId } = asked;
    const userInputs: Record<string, unknown> = {};
    if (answer.action === 'Accept') {
      for (const field of asked.fields) {
        const raw = answer.values?.[field.name] ?? '';
        if (field.type === 'boolean') userInputs[field.name] = raw === 'true';
        else if (!raw.trim()) {
          if (field.required) throw new Error(`Fill in "${field.name}".`);
        } else if (field.type === 'number') {
          const number = Number(raw);
          if (!Number.isFinite(number)) throw new Error(`"${field.name}" must be a number.`);
          userInputs[field.name] = number;
        } else userInputs[field.name] = raw;
      }
    }
    return {
      'user-input-response': {
        sourceRequestId,
        actionId,
        userAction: answer.action,
        ...(answer.action === 'Accept' ? { userInputs } : {}),
      },
    };
  }
  throw new Error('That answer does not match the question.');
}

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
  const statusParts = record(record(result.status).message).parts;
  const statusText = textOf(statusParts);
  const interactions = interactionsOf(statusParts);
  const asking = interactions.length ? { interactions } : {};
  const artifacts = Array.isArray(result.artifacts) ? result.artifacts : [result.artifact];
  const artifactText = artifacts.map((entry) => textOf(record(entry).parts)).join('');

  switch (kind) {
    case 'task':
      return {
        ...ids,
        kind: 'task',
        state: stateOf(result.status),
        text: artifactText || statusText,
        ...asking,
      };
    case 'status-update':
      return { ...ids, kind: 'status', state: stateOf(result.status), text: statusText, ...asking };
    case 'artifact-update':
      return { ...ids, kind: 'artifact', state: '', text: artifactText };
    case 'message':
      return { ...ids, kind: 'message', state: '', text: textOf(result.parts) };
    default:
      return { ...ids, kind: 'other', state: '', text: '' };
  }
}

/** Words in the demo message that pause the made-up task. */
function demoPause(text: string): Record<string, unknown> | null {
  const ids = { sourceRequestId: 'demo-source', actionId: 'demo-action' };
  if (text.includes('TRIGGER_CONFIRM')) {
    return {
      type: 'confirmation_required',
      prompt: 'Send this email?',
      requestId: 'demo-request',
      ...ids,
    };
  }
  if (text.includes('TRIGGER_INPUT')) {
    return {
      type: 'user_input_required',
      inputFields: { name: { type: 'String', isRequired: true } },
      ...ids,
    };
  }
  return null;
}

/** A made-up exchange so the screen works without an agent. */
export function demoA2aEvents(text: string, reply = false): unknown[] {
  const ids = { taskId: 'demo-task', contextId: 'demo-context' };
  const pause = reply ? null : demoPause(text);
  if (pause) {
    const parts = [
      { text: 'The task needs you.' },
      { mediaType: INTERACTION_TYPE, data: { 'input-required': pause } },
    ];
    return [
      {
        result: {
          statusUpdate: {
            ...ids,
            status: { state: 'TASK_STATE_INPUT_REQUIRED', message: { parts } },
          },
        },
      },
    ];
  }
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
