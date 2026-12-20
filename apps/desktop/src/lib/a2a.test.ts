import { describe, expect, it } from 'vitest';
import {
  INTERACTION_TYPE,
  buildA2aCall,
  buildInteractionResponse,
  currentLocation,
  demoA2aEvents,
  isPaused,
  isWorkIqUrl,
  readA2aEvent,
} from './a2a';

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

describe('Work IQ pauses and location', () => {
  const pausedWith = (data: unknown) =>
    readA2aEvent({
      result: {
        task: {
          id: 't',
          contextId: 'c',
          status: {
            state: 'TASK_STATE_INPUT_REQUIRED',
            message: { parts: [{ text: 'Please.' }, { mediaType: INTERACTION_TYPE, data }] },
          },
        },
      },
    }).interactions!;

  it('reads a confirmation and answers it with a data part', () => {
    const [asked] = pausedWith({
      'input-required': {
        type: 'confirmation_required',
        prompt: 'Send?',
        requestId: 'r',
        sourceRequestId: 's',
        actionId: 'a',
      },
    });
    const data = buildInteractionResponse(asked!, { type: 'confirmation', option: 'Deny' });
    expect(data).toEqual({
      'confirmation-response': {
        requestId: 'r',
        sourceRequestId: 's',
        actionId: 'a',
        confirmationOption: 'Deny',
      },
    });
    expect(buildA2aCall('1.0', 'send', { messageId: 'm', taskId: 't', data }).params).toMatchObject(
      { message: { taskId: 't', parts: [{ mediaType: INTERACTION_TYPE, data }] } },
    );
  });

  it('answers sign-in and form requests in the documented shapes', () => {
    const [auth] = pausedWith({
      'auth-required': { sourceRequestId: 's', actionId: 'a', signInUrl: 'https://x.test' },
    });
    expect(buildInteractionResponse(auth!, { type: 'auth' })).toEqual({
      'auth-response': { sourceRequestId: 's', actionId: 'a', status: 'Complete' },
    });

    const [form] = pausedWith({
      'input-required': {
        type: 'user_input_required',
        sourceRequestId: 's',
        actionId: 'a',
        inputFields: { name: { type: 'String', isRequired: true } },
      },
    });
    expect(() => buildInteractionResponse(form!, { type: 'form', action: 'Accept' })).toThrow(
      'name',
    );
    expect(
      buildInteractionResponse(form!, { type: 'form', action: 'Accept', values: { name: 'Ada' } }),
    ).toEqual({
      'user-input-response': {
        sourceRequestId: 's',
        actionId: 'a',
        userAction: 'Accept',
        userInputs: { name: 'Ada' },
      },
    });
    expect(buildInteractionResponse(form!, { type: 'form', action: 'Cancel' })).toEqual({
      'user-input-response': { sourceRequestId: 's', actionId: 'a', userAction: 'Cancel' },
    });
  });

  it('treats a question without fields as ordinary conversation', () => {
    expect(pausedWith({ 'input-required': { type: 'user_input_required' } })).toEqual([
      { type: 'text' },
    ]);
  });

  it('puts location on the message, for Work IQ only', () => {
    const location = currentLocation(new Date('2026-12-20T12:00:00Z'));
    const call = buildA2aCall('1.0', 'send', { text: 'hi', messageId: 'm', location });
    expect(call.params).toMatchObject({ message: { metadata: { Location: location } } });
    expect(isWorkIqUrl('https://workiq.svc.cloud.microsoft/a2a/')).toBe(true);
    expect(isWorkIqUrl('https://agent.example.com/a2a/')).toBe(false);
  });
});
