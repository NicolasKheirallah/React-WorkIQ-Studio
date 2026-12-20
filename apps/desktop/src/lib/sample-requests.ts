/** Synthetic requests against the offline demo, for a first look at Collections. */
import { newId } from '@workiq-studio/core';
import type { SavedRequest } from './ipc-types';

export function sampleRequests(): SavedRequest[] {
  const make = (name: string, toolName: string, args: Record<string, unknown>): SavedRequest => ({
    id: newId('request'),
    name,
    createdAt: new Date().toISOString(),
    toolName,
    transportKind: 'demo',
    arguments: args,
    folder: 'Examples',
    notes: 'Synthetic example for the offline demo.',
  });
  return [
    make('What changed in the launch plan', 'retrieve', {
      query: 'What changed in the Contoso launch plan this week?',
    }),
    make('List available agents', 'list_agents', {}),
    make('My recent messages', 'fetch', { entityUrls: ['/me/messages?$top=5'] }),
  ];
}
