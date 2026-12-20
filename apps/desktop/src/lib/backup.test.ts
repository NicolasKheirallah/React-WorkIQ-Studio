import { describe, expect, it } from 'vitest';
import { buildBackup, readBackup } from './backup';

const profile = {
  id: 'p1',
  name: 'A',
  clientId: 'c',
  tenant: 't',
  scopes: ['s'],
  createdAt: '',
  updatedAt: '',
};
const request = {
  id: 'r1',
  name: 'R',
  createdAt: '',
  toolName: 'fetch',
  transportKind: 'demo' as const,
  arguments: { accessToken: 'abc' },
};

describe('backup', () => {
  it('round-trips profiles and requests with secrets masked', () => {
    const text = buildBackup({ profiles: [profile], requests: [request], environments: [] });
    expect(text).not.toContain('"abc"');
    const restored = readBackup(text);
    expect(restored.profiles).toEqual([profile]);
    expect(restored.requests[0]!.name).toBe('R');
  });

  it('refuses other files and drops entries that are not well formed', () => {
    expect(() => readBackup('{"kind":"other"}')).toThrow('not a WorkIQ Studio backup');
    expect(
      readBackup('{"kind":"workiq-studio-backup","profiles":[{"id":1}],"requests":[null]}'),
    ).toEqual({ profiles: [], requests: [], environments: [] });
  });
});
