import { describe, expect, it } from 'vitest';
import { writePreview } from './write-preview';

describe('writePreview', () => {
  it('names the action and the target from the arguments', () => {
    expect(writePreview('delete_entity', { entityUrl: '/me/events/1' })).toBe(
      'Would delete /me/events/1.',
    );
    expect(
      writePreview('create_entity', { parentUrl: '/me/todo', jsonBody: '{"a":1,"b":2}' }),
    ).toBe('Would create under /me/todo, setting a, b.');
  });

  it('does not guess for a tool it does not know', () => {
    expect(writePreview('ask', { question: 'hi' })).toBeNull();
  });
});
