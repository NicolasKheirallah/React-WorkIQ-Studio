import { describe, expect, it } from 'vitest';
import { buildBackup, readBackup } from '@/lib/backup';
import { fromWorkspace, toWorkspace } from './workspace';

describe('workspace folder', () => {
  const backup = buildBackup({
    profiles: [],
    environments: [{ id: 'env-1', name: 'Dev', variables: { team: 'a' } }],
    requests: [
      {
        id: 'req-abc',
        name: 'Read me',
        toolName: 'fetch',
        createdAt: '2026-12-20T00:00:00Z',
        transportKind: 'demo',
        arguments: { z: 1, a: 2 },
      },
    ],
  });

  it('writes one stably ordered file per item and reads them back', () => {
    const files = toWorkspace(backup);
    expect([...files.keys()]).toEqual([
      'workspace.json',
      'requests/read-me-req-abc.json',
      'environments/dev-env-1.json',
    ]);
    expect(files.get('requests/read-me-req-abc.json')).toContain('"a": 2,\n    "z": 1');
    const restored = readBackup(fromWorkspace(files));
    expect(restored.requests).toEqual(readBackup(backup).requests);
    expect(restored.environments).toEqual(readBackup(backup).environments);
  });

  it('refuses a folder it did not create', () => {
    expect(() => fromWorkspace(new Map())).toThrow('not a WorkIQ Studio workspace');
  });
});
