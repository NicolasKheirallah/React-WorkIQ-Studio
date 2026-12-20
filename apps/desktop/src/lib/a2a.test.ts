import { describe, expect, it } from 'vitest';
import { buildA2aCall, demoA2aEvents, isPaused, readA2aEvent } from './a2a';

describe('buildA2aCall', () => {
  it('uses each version’s method names and message shape', () => {
    const modern = buildA2aCall('1.0', 'stream', { text: 'hi', messageId: 'm1' });
    expect(modern).toEqual({
      method: 'SendStreamingMessage',
      params: { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ text: 'hi' }] } },
    });
    const older = buildA2aCall('0.3', 'send', { text: 'hi', messageId: 'm1', taskId: 't' });
    expect(older.method).toBe('message/send');
    expect(older.params).toEqual({
      message: {
        kind: 'message',
        messageId: 'm1',
        role: 'user',
        parts: [{ kind: 'text', text: 'hi' }],
        taskId: 't',
      },
    });
    expect(buildA2aCall('1.0', 'cancel', { taskId: 't' })).toEqual({
      method: 'CancelTask',
      params: { id: 't' },
    });
  });
});

describe('readA2aEvent', () => {
  it('reads both versions and notices paused tasks', () => {
    const paused = readA2aEvent({
      result: {
        statusUpdate: {
          taskId: 't',
          contextId: 'c',
          status: { state: 'TASK_STATE_INPUT_REQUIRED', message: { parts: [{ text: 'Which?' }] } },
        },
      },
    });
    expect(paused).toEqual({
      kind: 'status',
      state: 'input-required',
      text: 'Which?',
      taskId: 't',
      contextId: 'c',
    });
    expect(isPaused(paused.state)).toBe(true);
    expect(
      readA2aEvent({
        result: {
          kind: 'artifact-update',
          taskId: 't',
          artifact: { parts: [{ kind: 'text', text: 'done' }] },
        },
      }),
    ).toMatchObject({ kind: 'artifact', text: 'done' });
    expect(readA2aEvent({ error: { code: -32001, message: 'Task not found' } })).toMatchObject({
      kind: 'error',
      text: 'Task not found',
    });
    expect(readA2aEvent(demoA2aEvents('hi')[0])).toMatchObject({ kind: 'task' });
  });
});
