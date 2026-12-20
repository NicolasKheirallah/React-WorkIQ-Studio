/** Resources, prompts, wire frames and `input_required` questions from an MCP server. */
import type { McpResume, WireFrame } from './ipc-types';

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : []);

export interface McpResource {
  uri: string;
  name: string;
  description: string;
}
export interface McpPrompt {
  name: string;
  description: string;
  arguments: Array<{ name: string; required: boolean }>;
}

export const readResources = (result: unknown): McpResource[] =>
  list(record(result).resources).map((entry) => ({
    uri: text(entry.uri),
    name: text(entry.name) || text(entry.uri),
    description: text(entry.description),
  }));

export const readPrompts = (result: unknown): McpPrompt[] =>
  list(record(result).prompts).map((entry) => ({
    name: text(entry.name),
    description: text(entry.description),
    arguments: list(entry.arguments).map((argument) => ({
      name: text(argument.name),
      required: argument.required === true,
    })),
  }));

export function describeFrame(frame: WireFrame): string {
  const message = record(frame.message);
  if (frame.direction === 'http') {
    const retry = text(record(message.headers)['retry-after']);
    return `HTTP ${message.status} in ${message.elapsedMs} ms${retry ? ` · retry after ${retry} s` : ''}`;
  }
  if (message.method) return text(message.method);
  return message.error ? 'error reply' : 'reply';
}

export const toolsChanged = (frames: readonly WireFrame[]) =>
  frames.some(
    (frame) =>
      frame.direction === 'in' &&
      record(frame.message).method === 'notifications/tools/list_changed',
  );

export interface ElicitationField {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean';
  options: string[];
  required: boolean;
  description: string;
}
export interface Elicitation {
  requestState?: unknown;
  taskId?: string;
  questions: Array<{ key: string; message: string; fields: ElicitationField[] }>;
}

/** Null when the server asks for something other than a form, which is not answered. */
export function parseElicitation(result: unknown): Elicitation | null {
  const root = record(result);
  const requests = Object.entries(record(root.inputRequests));
  if (requests.length === 0) return null;
  const questions = [];
  for (const [key, value] of requests) {
    const request = record(value);
    if (request.method !== 'elicitation/create') return null;
    const params = record(request.params);
    // Only form questions are declared; a server asking for another mode is not answered.
    if (params.mode !== undefined && params.mode !== 'form') return null;
    const schema = record(params.requestedSchema);
    const required = Array.isArray(schema.required) ? schema.required : [];
    questions.push({
      key,
      message: text(params.message),
      fields: Object.entries(record(schema.properties)).map(([name, property]) => {
        const shape = record(property);
        const type = ['number', 'integer', 'boolean'].includes(text(shape.type))
          ? (shape.type as ElicitationField['type'])
          : 'string';
        return {
          name,
          type,
          options: Array.isArray(shape.enum) ? shape.enum.filter((o) => typeof o === 'string') : [],
          required: required.includes(name),
          description: text(shape.description),
        };
      }),
    });
  }
  return {
    requestState: root.requestState,
    ...(text(root.taskId) ? { taskId: text(root.taskId) } : {}),
    questions,
  };
}

/** `values` are keyed `question.field`. */
export function buildResponses(
  asked: Elicitation,
  values: Record<string, string>,
  action: 'accept' | 'decline',
): McpResume {
  const inputResponses = Object.fromEntries(
    asked.questions.map((question) => {
      if (action === 'decline') return [question.key, { action }];
      const content: Record<string, unknown> = {};
      for (const field of question.fields) {
        const raw = values[`${question.key}.${field.name}`] ?? '';
        if (field.type === 'boolean') content[field.name] = raw === 'true';
        else if (!raw) {
          if (field.required) throw new Error(`Fill in "${field.name}".`);
        } else if (field.type === 'string') content[field.name] = raw;
        else {
          const number = Number(raw);
          if (!Number.isFinite(number) || (field.type === 'integer' && !Number.isInteger(number))) {
            throw new Error(
              `"${field.name}" must be ${field.type === 'integer' ? 'a whole' : 'a'} number.`,
            );
          }
          content[field.name] = number;
        }
      }
      return [question.key, { action, content }];
    }),
  );
  return {
    inputResponses,
    ...(asked.requestState === undefined ? {} : { requestState: asked.requestState }),
    ...(asked.taskId ? { taskId: asked.taskId } : {}),
  };
}

/** Synthetic answers so the screen can be tried without a server. */
export function demoRead(method: string, params: Record<string, unknown>): unknown {
  switch (method) {
    case 'resources/list':
      return {
        resources: [
          {
            uri: 'demo://contoso/launch-plan',
            name: 'Launch plan (synthetic)',
            description: 'A made-up document.',
          },
        ],
      };
    case 'resources/read':
      return {
        contents: [{ uri: params.uri, mimeType: 'text/plain', text: 'Synthetic resource text.' }],
      };
    case 'prompts/list':
      return {
        prompts: [
          {
            name: 'summarise',
            description: 'Summarise a topic (synthetic).',
            arguments: [{ name: 'topic', required: true }],
          },
        ],
      };
    case 'prompts/get':
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Summarise ${String(record(params.arguments).topic ?? '')}.`,
            },
          },
        ],
      };
    default:
      return {};
  }
}
